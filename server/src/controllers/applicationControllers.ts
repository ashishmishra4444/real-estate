import { Request, Response } from "express";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export const listApplications = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userId, userType } = req.query;

    let whereClause = {};

    if (userId && userType) {
      if (userType === "tenant") {
        whereClause = { tenantCognitoId: String(userId) };
      } else if (userType === "manager") {
        whereClause = {
          property: {
            managerCognitoId: String(userId),
          },
        };
      }
    }

    const applications = await prisma.application.findMany({
      where: whereClause,
      include: {
        property: {
          include: {
            location: true,
            manager: true,
          },
        },
        tenant: true,
        lease: true,
      },
    });

    function calculateNextPaymentDate(startDate: Date, endDate: Date): Date {
      const today = new Date();
      const nextPaymentDate = new Date(startDate);
      while (nextPaymentDate <= today && nextPaymentDate < endDate) {
        nextPaymentDate.setMonth(nextPaymentDate.getMonth() + 1);
      }
      return nextPaymentDate;
    }

    const formattedApplications = applications.map((app) => ({
      ...app,
      property: {
        ...app.property,
        address: app.property.location.address,
      },
      manager: app.property.manager,
      lease: app.lease
        ? {
            ...app.lease,
            nextPaymentDate: calculateNextPaymentDate(
              app.lease.startDate,
              app.lease.endDate,
            ),
          }
        : null,
    }));

    res.json(formattedApplications);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving applications: ${error.message}` });
  }
};

export const createApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const {
      applicationDate,
      propertyId,
      tenantCognitoId,
      name,
      email,
      phoneNumber,
      message,
    } = req.body;

    const propertyIdNumber = Number(propertyId);
    const property = await prisma.property.findUnique({
      where: { id: propertyIdNumber },
      select: { id: true },
    });

    if (!property) {
      res.status(404).json({ message: "Property not found" });
      return;
    }

    const existingApplication = await prisma.application.findFirst({
      where: {
        propertyId: propertyIdNumber,
        tenantCognitoId,
        status: { in: ["Pending", "Approved"] },
      },
      orderBy: { applicationDate: "desc" },
    });

    if (existingApplication) {
      const conflictMessage =
        existingApplication.status === "Approved"
          ? "You have already been approved for this property."
          : "You already have a pending application for this property.";
      res.status(409).json({ message: conflictMessage });
      return;
    }

    // Create the application without a lease; a lease is only created when approved
    const newApplication = await prisma.application.create({
      data: {
        applicationDate: new Date(applicationDate),
        status: "Pending",
        name,
        email,
        phoneNumber,
        message,
        property: {
          connect: { id: propertyIdNumber },
        },
        tenant: {
          connect: { cognitoId: tenantCognitoId },
        },
      },
      include: {
        property: true,
        tenant: true,
        lease: true,
      },
    });

    res.status(201).json(newApplication);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error creating application: ${error.message}` });
  }
};

export const updateApplicationStatus = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applicationId = Number(req.params.id);
    const { status } = req.body;

    if (Number.isNaN(applicationId)) {
      res.status(400).json({ message: "Invalid application ID." });
      return;
    }

    if (!["Pending", "Approved", "Denied"].includes(status)) {
      res.status(400).json({ message: "Invalid application status." });
      return;
    }

    const updatedApplication = await prisma.$transaction(async (tx) => {
      // Lock the application row so concurrent double-clicks wait until this
      // transaction finishes before checking leaseId (prevents duplicate leases).
      const lockedRows = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM "Application" WHERE id = ${applicationId} FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        return null;
      }

      const application = await tx.application.findUnique({
        where: { id: applicationId },
        include: {
          property: true,
          tenant: true,
        },
      });

      if (!application) {
        return null;
      }

      if (status === "Approved" && !application.leaseId) {
        const startDate = new Date();
        const endDate = new Date(startDate);
        // Standard Indian residential lease tenure: 11 months
        endDate.setMonth(endDate.getMonth() + 11);

        const newLease = await tx.lease.create({
          data: {
            startDate,
            endDate,
            rent: application.property.pricePerMonth,
            deposit: application.property.securityDeposit,
            propertyId: application.propertyId,
            tenantCognitoId: application.tenantCognitoId,
          },
        });

        const moveInAmount =
          application.property.pricePerMonth +
          application.property.securityDeposit;

        // Create the first Pending Move-In bill inside the same ACID transaction
        await tx.payment.create({
          data: {
            leaseId: newLease.id,
            amountDue: moveInAmount,
            amountPaid: 0,
            dueDate: startDate,
            paymentDate: startDate,
            paymentStatus: "Pending",
            description:
              "Move-In Payment (1st Month Rent + Refundable Security Deposit)",
          },
        });

        // Connect the tenant to the property
        await tx.property.update({
          where: { id: application.propertyId },
          data: {
            tenants: {
              connect: { cognitoId: application.tenantCognitoId },
            },
          },
        });

        // Update application status and link the newly created lease
        await tx.application.update({
          where: { id: applicationId },
          data: { status, leaseId: newLease.id },
        });
      } else {
        await tx.application.update({
          where: { id: applicationId },
          data: { status },
        });
      }

      return tx.application.findUnique({
        where: { id: applicationId },
        include: {
          property: {
            include: {
              location: true,
              manager: {
                select: {
                  name: true,
                  email: true,
                  phoneNumber: true,
                },
              },
            },
          },
          tenant: true,
          lease: true,
        },
      });
    });

    if (!updatedApplication) {
      res.status(404).json({ message: "Application not found." });
      return;
    }

    res.json(updatedApplication);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error updating application status: ${error.message}` });
  }
};
