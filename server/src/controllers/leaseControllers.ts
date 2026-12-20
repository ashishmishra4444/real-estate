import { Request, Response } from "express";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export const getLeases = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    const userRole = req.user?.role?.toLowerCase();

    if (!userId || !userRole) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const leases = await prisma.lease.findMany({
      where:
        userRole === "manager"
          ? { property: { managerCognitoId: userId } }
          : { tenantCognitoId: userId },
      include: {
        tenant: true,
        property: true,
      },
    });
    res.json(leases);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving leases: ${error.message}` });
  }
};

export const getLeasePayments = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const leaseId = Number(req.params.id);
    const userId = req.user?.id;

    if (Number.isNaN(leaseId)) {
      res.status(400).json({ message: "Invalid lease ID" });
      return;
    }

    if (!userId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const lease = await prisma.lease.findUnique({
      where: { id: leaseId },
      include: { property: { select: { managerCognitoId: true } } },
    });

    if (!lease) {
      res.status(404).json({ message: "Lease not found" });
      return;
    }

    const isAuthorized =
      lease.tenantCognitoId === userId ||
      lease.property.managerCognitoId === userId;

    if (!isAuthorized) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    const payments = await prisma.payment.findMany({
      where: { leaseId },
    });
    res.json(payments);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving lease payments: ${error.message}` });
  }
};
