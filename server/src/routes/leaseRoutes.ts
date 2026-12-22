import express from "express";
import {
  createPaymentOrder,
  getLeasePayments,
  getLeases,
  verifyPayment,
} from "../controllers/leaseControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

router.get("/", authMiddleware(["manager", "tenant"]), getLeases);
router.get(
  "/:id/payments",
  authMiddleware(["manager", "tenant"]),
  getLeasePayments,
);
router.post(
  "/:id/payments/order",
  authMiddleware(["tenant"]),
  createPaymentOrder,
);
router.post(
  "/:id/payments/verify",
  authMiddleware(["tenant"]),
  verifyPayment,
);

export default router;
