import crypto from "crypto";
import { Request, Response } from "express";
import { Prisma, PrismaClient } from "@prisma/client";
import Razorpay from "razorpay";

const prisma = new PrismaClient();
const TOTAL_LEASE_MONTHS = 11;

const getRazorpayConfig = () => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    throw new Error(
      "Razorpay keys are not configured on the server (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).",
    );
  }

  return {
    keyId,
    keySecret,
    client: new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    }),
  };
};

const formatPaymentMethod = (method?: string | null): string => {
  switch ((method || "").toLowerCase()) {
    case "upi":
      return "UPI";
    case "card":
      return "Card";
    case "netbanking":
      return "Netbanking";
    case "wallet":
      return "Wallet";
    case "emi":
      return "EMI";
    case "paylater":
      return "Pay Later";
    default:
      return "Razorpay";
  }
};

const calculateCycleDueDate = (startDate: Date, cycleIndex: number): Date => {
  const dueDate = new Date(startDate);
  dueDate.setMonth(dueDate.getMonth() + cycleIndex);
  return dueDate;
};

class PaymentConflictError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 409) {
    super(message);
    this.statusCode = statusCode;
  }
}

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
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    });
    res.json(payments);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving lease payments: ${error.message}` });
  }
};

export const createPaymentOrder = async (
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
      include: {
        property: {
          select: {
            id: true,
            name: true,
            pricePerMonth: true,
            securityDeposit: true,
          },
        },
        payments: {
          orderBy: [{ dueDate: "asc" }, { id: "asc" }],
        },
      },
    });

    if (!lease) {
      res.status(404).json({ message: "Lease not found" });
      return;
    }

    if (lease.tenantCognitoId !== userId) {
      res
        .status(403)
        .json({ message: "Only the lease tenant can initiate payments." });
      return;
    }

    // Calculate payable amount strictly on the backend from PostgreSQL.
    // Never trust an amount sent from the browser.
    const unpaidPayment = lease.payments.find(
      (p) =>
        (p.paymentStatus === "Pending" ||
          p.paymentStatus === "Overdue" ||
          p.paymentStatus === "PartiallyPaid") &&
        p.amountDue - p.amountPaid > 0,
    );

    const paidCount = lease.payments.filter(
      (p) => p.paymentStatus === "Paid",
    ).length;

    let amountInRupees: number;
    let paymentId: number | null = null;
    let description: string;
    let dueDate: Date;
    let cycleNumber: number;

    if (unpaidPayment) {
      amountInRupees = Number(
        (unpaidPayment.amountDue - unpaidPayment.amountPaid).toFixed(2),
      );
      paymentId = unpaidPayment.id;
      description = unpaidPayment.description || "Pending Rent Payment";
      dueDate = unpaidPayment.dueDate;
      cycleNumber = paidCount + 1;
    } else {
      if (paidCount >= TOTAL_LEASE_MONTHS) {
        res.status(400).json({
          message: `All ${TOTAL_LEASE_MONTHS} monthly payments for this lease are already paid.`,
        });
        return;
      }

      cycleNumber = paidCount + 1;
      amountInRupees = Number(lease.rent.toFixed(2));
      description = `Monthly Rent - Month ${cycleNumber}`;
      dueDate = calculateCycleDueDate(lease.startDate, paidCount);
    }

    const amountInPaise = Math.round(amountInRupees * 100);
    if (!Number.isFinite(amountInPaise) || amountInPaise < 100) {
      res
        .status(400)
        .json({ message: "Calculated payment amount is invalid." });
      return;
    }

    const { client: razorpay, keyId } = getRazorpayConfig();

    const receipt = `lease_${leaseId}_${paymentId ?? `m${cycleNumber}`}_${Date.now()}`.slice(
      0,
      40,
    );

    const order = await razorpay.orders.create({
      amount: amountInPaise,
      currency: "INR",
      receipt,
      notes: {
        leaseId: String(leaseId),
        tenantCognitoId: userId,
        paymentId: paymentId ? String(paymentId) : "",
        cycleNumber: String(cycleNumber),
        description,
      },
    });

    res.status(201).json({
      orderId: order.id,
      amount: order.amount,
      amountInRupees,
      currency: order.currency,
      keyId,
      paymentId,
      description,
      dueDate,
      leaseId,
      cycleNumber,
    });
  } catch (error: any) {
    res.status(500).json({
      message: `Error creating payment order: ${error?.error?.description || error.message}`,
    });
  }
};

export const verifyPayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const leaseId = Number(req.params.id);
    const userId = req.user?.id;
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      req.body;

    if (Number.isNaN(leaseId)) {
      res.status(400).json({ message: "Invalid lease ID" });
      return;
    }

    if (!userId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    if (
      typeof razorpay_order_id !== "string" ||
      typeof razorpay_payment_id !== "string" ||
      typeof razorpay_signature !== "string" ||
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      res.status(400).json({
        message:
          "Missing required Razorpay verification fields (order ID, payment ID, signature).",
      });
      return;
    }

    const lease = await prisma.lease.findUnique({
      where: { id: leaseId },
    });

    if (!lease) {
      res.status(404).json({ message: "Lease not found" });
      return;
    }

    if (lease.tenantCognitoId !== userId) {
      res
        .status(403)
        .json({ message: "Only the lease tenant can verify payments." });
      return;
    }

    const { client: razorpay, keySecret } = getRazorpayConfig();

    // Verify HMAC-SHA256 signature using constant-time comparison to prevent timing attacks
    const expectedSignatureHex = crypto
      .createHmac("sha256", keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    const expectedBuffer = Buffer.from(expectedSignatureHex, "utf8");
    const providedBuffer = Buffer.from(razorpay_signature, "utf8");

    const isValidSignature =
      expectedBuffer.length === providedBuffer.length &&
      crypto.timingSafeEqual(expectedBuffer, providedBuffer);

    if (!isValidSignature) {
      res.status(400).json({ message: "Invalid payment signature." });
      return;
    }

    // Fetch authoritative order & payment details directly from Razorpay
    const [razorpayPayment, razorpayOrder] = await Promise.all([
      razorpay.payments.fetch(razorpay_payment_id),
      razorpay.orders.fetch(razorpay_order_id),
    ]);

    if (razorpayPayment.order_id !== razorpay_order_id) {
      res.status(400).json({
        message: "Payment does not belong to the specified Razorpay order.",
      });
      return;
    }

    if (String(razorpayOrder.notes?.leaseId || "") !== String(leaseId)) {
      res.status(403).json({
        message: "This payment order does not belong to the requested lease.",
      });
      return;
    }

    if (
      razorpayPayment.status !== "captured" &&
      razorpayPayment.status !== "authorized"
    ) {
      res.status(400).json({
        message: `Payment is not completed (status: ${razorpayPayment.status}).`,
      });
      return;
    }

    if (
      razorpayPayment.currency !== "INR" ||
      Number(razorpayPayment.amount) !== Number(razorpayOrder.amount)
    ) {
      res.status(400).json({
        message: "Payment amount or currency does not match the order.",
      });
      return;
    }

    const paidAmountInRupees = Number(
      (Number(razorpayPayment.amount) / 100).toFixed(2),
    );
    const paymentMethod = formatPaymentMethod(razorpayPayment.method);
    const notePaymentId = razorpayOrder.notes?.paymentId
      ? Number(razorpayOrder.notes.paymentId)
      : null;
    const noteDescription = razorpayOrder.notes?.description
      ? String(razorpayOrder.notes.description)
      : null;

    const savedPayment = await prisma.$transaction(async (tx) => {
      // Lock the lease row to prevent concurrent verify calls from racing
      await tx.$queryRaw`
        SELECT id FROM "Lease" WHERE id = ${leaseId} FOR UPDATE
      `;

      // Check idempotency: make sure this Razorpay transactionId was never processed
      const existingTransaction = await tx.payment.findUnique({
        where: { transactionId: razorpay_payment_id },
      });

      if (existingTransaction) {
        throw new PaymentConflictError(
          "This payment has already been processed.",
          409,
        );
      }

      if (notePaymentId && !Number.isNaN(notePaymentId)) {
        const pendingPayment = await tx.payment.findFirst({
          where: { id: notePaymentId, leaseId },
        });

        if (!pendingPayment) {
          throw new PaymentConflictError(
            "Referenced pending payment record was not found for this lease.",
            404,
          );
        }

        if (pendingPayment.paymentStatus === "Paid") {
          throw new PaymentConflictError(
            "This bill has already been marked as Paid.",
            409,
          );
        }

        const newAmountPaid = Number(
          (pendingPayment.amountPaid + paidAmountInRupees).toFixed(2),
        );
        const isFullyPaid = newAmountPaid + 0.01 >= pendingPayment.amountDue;

        return tx.payment.update({
          where: { id: pendingPayment.id },
          data: {
            amountPaid: newAmountPaid,
            paymentDate: new Date(),
            paymentStatus: isFullyPaid ? "Paid" : "PartiallyPaid",
            paymentMethod,
            transactionId: razorpay_payment_id,
          },
        });
      }

      const paidCount = await tx.payment.count({
        where: { leaseId, paymentStatus: "Paid" },
      });

      if (paidCount >= TOTAL_LEASE_MONTHS) {
        throw new PaymentConflictError(
          `All ${TOTAL_LEASE_MONTHS} monthly payments for this lease are already paid.`,
          400,
        );
      }

      const cycleNumber = paidCount + 1;
      const dueDate = calculateCycleDueDate(lease.startDate, paidCount);

      return tx.payment.create({
        data: {
          leaseId,
          amountDue: paidAmountInRupees,
          amountPaid: paidAmountInRupees,
          dueDate,
          paymentDate: new Date(),
          paymentStatus: "Paid",
          paymentMethod,
          transactionId: razorpay_payment_id,
          description: noteDescription || `Monthly Rent - Month ${cycleNumber}`,
        },
      });
    });

    res.json({
      message: "Payment verified and recorded successfully.",
      payment: savedPayment,
    });
  } catch (error: any) {
    if (error instanceof PaymentConflictError) {
      res.status(error.statusCode).json({ message: error.message });
      return;
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      res.status(409).json({
        message: "This payment has already been processed.",
      });
      return;
    }

    res.status(500).json({
      message: `Error verifying payment: ${error?.error?.description || error.message}`,
    });
  }
};
