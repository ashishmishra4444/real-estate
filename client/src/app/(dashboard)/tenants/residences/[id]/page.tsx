"use client";

import Loading from "@/components/Loading";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  downloadAllReceiptsPdf,
  downloadLeaseAgreementPdf,
  downloadPaymentReceiptPdf,
} from "@/lib/pdf";
import { loadRazorpayScript } from "@/lib/razorpay";
import { formatCurrency } from "@/lib/utils";
import {
  useCreatePaymentOrderMutation,
  useGetAuthUserQuery,
  useGetLeasesQuery,
  useGetPaymentsQuery,
  useGetPropertyQuery,
  useVerifyPaymentMutation,
} from "@/state/api";
import { Lease, Payment, Property } from "@/types/prismaTypes";
import {
  ArrowDownToLineIcon,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileText,
  Loader2,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import Image from "next/image";
import { useParams } from "next/navigation";
import React, { useState } from "react";
import { toast } from "sonner";

const TOTAL_LEASE_MONTHS = 11;

type PropertyWithManager = Property & {
  manager?: {
    name: string;
    email: string;
    phoneNumber: string;
  };
};

const getPendingPayment = (payments: Payment[]): Payment | undefined => {
  return payments.find(
    (p) =>
      (p.paymentStatus === "Pending" ||
        p.paymentStatus === "Overdue" ||
        p.paymentStatus === "PartiallyPaid") &&
      p.amountDue - p.amountPaid > 0,
  );
};

const calculateNextPaymentLabel = (
  startDate: string,
  endDate: string,
  payments: Payment[],
): string => {
  const start = new Date(startDate);
  const end = new Date(endDate);

  if (Number.isNaN(start.getTime())) return "N/A";

  const pendingPayment = getPendingPayment(payments);
  if (pendingPayment) {
    const dueDate = new Date(pendingPayment.dueDate);
    if (!Number.isNaN(dueDate.getTime())) {
      return `Due (${dueDate.toLocaleDateString("en-IN")})`;
    }
    return "Due Now";
  }

  const paidCount = payments.filter((p) => p.paymentStatus === "Paid").length;
  if (paidCount >= TOTAL_LEASE_MONTHS) {
    return "All 11 Paid";
  }

  if (!Number.isNaN(end.getTime()) && new Date() > end) {
    return "Lease Ended";
  }

  const nextPayment = new Date(start);
  nextPayment.setMonth(nextPayment.getMonth() + paidCount);

  if (!Number.isNaN(end.getTime()) && nextPayment > end) {
    return "All Paid";
  }

  return nextPayment.toLocaleDateString("en-IN");
};

const RentPaymentCard = ({
  currentLease,
  property,
  payments,
  tenantInfo,
}: {
  currentLease: Lease;
  property: PropertyWithManager;
  payments: Payment[];
  tenantInfo?: { name?: string; email?: string; phoneNumber?: string };
}) => {
  const [createPaymentOrder] = useCreatePaymentOrderMutation();
  const [verifyPayment] = useVerifyPaymentMutation();
  const [isPaying, setIsPaying] = useState(false);

  const pendingPayment = getPendingPayment(payments);
  const paidPayments = payments.filter((p) => p.paymentStatus === "Paid");
  const paidCount = paidPayments.length;
  const lastPaid = paidPayments[paidPayments.length - 1];
  const allMonthsPaid = !pendingPayment && paidCount >= TOTAL_LEASE_MONTHS;

  const isMoveInBill = Boolean(
    pendingPayment?.description?.toLowerCase().includes("move-in"),
  );

  const payableAmount = pendingPayment
    ? Math.max(0, pendingPayment.amountDue - pendingPayment.amountPaid)
    : currentLease.rent;

  const nextCycleNumber = paidCount + 1;
  const nextCycleDueDate = new Date(currentLease.startDate);
  nextCycleDueDate.setMonth(nextCycleDueDate.getMonth() + paidCount);

  const handlePayNow = async () => {
    if (isPaying) return;
    setIsPaying(true);

    try {
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        toast.error(
          "Could not load Razorpay Checkout. Please check your internet connection.",
        );
        setIsPaying(false);
        return;
      }

      const orderResult = await createPaymentOrder(currentLease.id).unwrap();
      const checkoutKey =
        process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || orderResult.keyId;

      if (!checkoutKey) {
        toast.error("Razorpay key ID is not configured.");
        setIsPaying(false);
        return;
      }

      const razorpay = new window.Razorpay({
        key: checkoutKey,
        amount: orderResult.amount,
        currency: orderResult.currency,
        name: "Rentora",
        description: `${property.name} — ${orderResult.description}`,
        order_id: orderResult.orderId,
        prefill: {
          name: tenantInfo?.name || "",
          email: tenantInfo?.email || "",
          contact: tenantInfo?.phoneNumber || "",
        },
        notes: {
          leaseId: String(currentLease.id),
          property: property.name,
        },
        theme: {
          color: "#181825",
        },
        handler: async (response) => {
          try {
            await verifyPayment({
              leaseId: currentLease.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }).unwrap();
          } finally {
            setIsPaying(false);
          }
        },
        modal: {
          ondismiss: () => {
            setIsPaying(false);
            toast.info("Payment cancelled. No amount was deducted.");
          },
        },
      });

      razorpay.on("payment.failed", (failure) => {
        setIsPaying(false);
        toast.error(
          failure?.error?.description ||
            "Payment failed in Razorpay. Please try again.",
        );
      });

      razorpay.open();
    } catch {
      setIsPaying(false);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-md overflow-hidden p-6 mt-10 md:mt-0 flex-1 flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-2 mb-1">
          <h2 className="text-2xl font-bold">Rent & Dues Payment</h2>
          <span className="text-xs font-semibold bg-primary-100 text-primary-800 px-2.5 py-1 rounded-full shrink-0">
            {paidCount}/{TOTAL_LEASE_MONTHS} Paid
          </span>
        </div>
        <p className="text-sm text-gray-500 mb-5">
          Pay securely in INR (₹) via UPI, Cards, or Netbanking powered by
          Razorpay Test Mode.
        </p>

        {allMonthsPaid ? (
          <div className="border border-green-200 bg-green-50 rounded-xl p-5 flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-green-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-semibold text-green-900">
                All 11 lease payments are complete
              </h3>
              <p className="text-sm text-green-700 mt-1">
                You have no pending dues for this 11-month lease agreement. You
                can download receipts anytime from Billing History below.
              </p>
            </div>
          </div>
        ) : (
          <div className="border border-primary-200 bg-gray-50 rounded-xl p-5">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-primary-700 text-white flex items-center justify-center shrink-0">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-primary-900">
                    {pendingPayment
                      ? isMoveInBill
                        ? "Move-In Payment Due"
                        : pendingPayment.description || "Pending Rent Due"
                      : `Monthly Rent — Month ${nextCycleNumber}`}
                  </h3>
                  <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                    <Clock className="w-3.5 h-3.5" />
                    Due:{" "}
                    {pendingPayment
                      ? new Date(pendingPayment.dueDate).toLocaleDateString(
                          "en-IN",
                        )
                      : nextCycleDueDate.toLocaleDateString("en-IN")}
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                  pendingPayment?.paymentStatus === "Overdue"
                    ? "bg-red-100 text-red-800 border-red-200"
                    : "bg-amber-100 text-amber-800 border-amber-200"
                }`}
              >
                {pendingPayment ? pendingPayment.paymentStatus : "Upcoming"}
              </span>
            </div>

            {isMoveInBill ? (
              <div className="space-y-1.5 text-sm border-t border-b border-gray-200 py-3 my-3">
                <div className="flex justify-between text-gray-600">
                  <span>1st Month Rent</span>
                  <span>{formatCurrency(property.pricePerMonth)}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Refundable Security Deposit</span>
                  <span>{formatCurrency(property.securityDeposit)}</span>
                </div>
                {pendingPayment && pendingPayment.amountPaid > 0 && (
                  <div className="flex justify-between text-green-700 font-medium">
                    <span>Already Paid</span>
                    <span>-{formatCurrency(pendingPayment.amountPaid)}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="border-t border-gray-200 my-3" />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-gray-500">Total Payable</div>
                <div className="text-2xl font-bold text-primary-900">
                  {formatCurrency(payableAmount)}
                </div>
              </div>
              <button
                onClick={handlePayNow}
                disabled={isPaying}
                className="bg-primary-700 hover:bg-primary-800 disabled:opacity-60 text-white font-semibold py-2.5 px-5 rounded-lg flex items-center gap-2 transition cursor-pointer"
              >
                {isPaying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <CreditCard className="w-4 h-4" />
                    Pay Now via Razorpay
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {lastPaid && (
          <div className="mt-4 bg-green-50/70 border border-green-200 rounded-lg px-4 py-2.5 text-xs text-green-900 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Check className="w-4 h-4 text-green-600 shrink-0" />
              <span>
                Last paid via{" "}
                <strong>{lastPaid.paymentMethod || "Razorpay"}</strong> on{" "}
                {new Date(lastPaid.paymentDate).toLocaleDateString("en-IN")}
              </span>
            </div>
            {lastPaid.transactionId && (
              <span className="font-mono text-[11px] bg-white border border-green-200 px-2 py-0.5 rounded">
                {lastPaid.transactionId}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center gap-2 text-xs text-gray-500">
        <ShieldCheck className="w-4 h-4 text-green-600 shrink-0" />
        <span>
          Amounts are calculated on the server and verified via Razorpay
          HMAC-SHA256 signatures.
        </span>
      </div>
    </div>
  );
};

const ResidenceCard = ({
  property,
  currentLease,
  payments,
  tenantInfo,
}: {
  property: PropertyWithManager;
  currentLease: Lease;
  payments: Payment[];
  tenantInfo?: { name?: string; email?: string; phoneNumber?: string };
}) => {
  const [imgSrc, setImgSrc] = useState(
    property.photoUrls?.[0] || "/placeholder.jpg",
  );
  const [isManagerOpen, setIsManagerOpen] = useState(false);

  const managerInfo = property.manager || currentLease.property?.manager;

  const handleDownloadAgreement = () => {
    downloadLeaseAgreementPdf({
      leaseId: currentLease.id,
      startDate: currentLease.startDate,
      endDate: currentLease.endDate,
      rent: currentLease.rent,
      deposit: currentLease.deposit,
      property: {
        name: property.name,
        propertyType: property.propertyType,
        beds: property.beds,
        baths: property.baths,
        squareFeet: property.squareFeet,
        isPetsAllowed: property.isPetsAllowed,
        isParkingIncluded: property.isParkingIncluded,
        location: property.location,
      },
      landlord: {
        name: managerInfo?.name,
        email: managerInfo?.email,
        phoneNumber: managerInfo?.phoneNumber,
      },
      tenant: {
        name: tenantInfo?.name || currentLease.tenant?.name,
        email: tenantInfo?.email || currentLease.tenant?.email,
        phoneNumber:
          tenantInfo?.phoneNumber || currentLease.tenant?.phoneNumber,
      },
    });
  };

  return (
    <>
      <div className="bg-white rounded-xl shadow-md overflow-hidden p-6 flex-1 flex flex-col justify-between">
        {/* Header */}
        <div className="flex flex-col sm:flex-row gap-5">
          <div className="relative w-full sm:w-64 h-36 rounded-xl overflow-hidden shrink-0 bg-gray-100">
            <Image
              src={imgSrc}
              alt={property.name}
              fill
              sizes="(max-width: 640px) 100vw, 256px"
              onError={() => setImgSrc("/placeholder.jpg")}
              className="object-cover"
            />
          </div>

          <div className="flex flex-col justify-between min-w-0">
            <div>
              <div className="bg-green-500 w-fit text-white px-4 py-1 rounded-full text-sm font-semibold">
                Active Lease (11 Months)
              </div>

              <h2 className="text-2xl font-bold my-2 truncate">
                {property.name}
              </h2>
              <div className="flex items-center mb-2 text-gray-600">
                <MapPin className="w-4 h-4 mr-1 shrink-0" />
                <span>
                  {property.location.city}, {property.location.state},{" "}
                  {property.location.country}
                </span>
              </div>
            </div>
            <div className="text-xl font-bold">
              {formatCurrency(currentLease.rent)}{" "}
              <span className="text-gray-500 text-sm font-normal">/ month</span>
            </div>
          </div>
        </div>
        {/* Dates */}
        <div>
          <hr className="my-4" />
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div className="xl:flex">
              <div className="text-gray-500 mr-2">Start Date: </div>
              <div className="font-semibold">
                {new Date(currentLease.startDate).toLocaleDateString("en-IN")}
              </div>
            </div>
            <div className="hidden sm:block border-[0.5px] border-primary-300 h-4" />
            <div className="xl:flex">
              <div className="text-gray-500 mr-2">End Date: </div>
              <div className="font-semibold">
                {new Date(currentLease.endDate).toLocaleDateString("en-IN")}
              </div>
            </div>
            <div className="hidden sm:block border-[0.5px] border-primary-300 h-4" />
            <div className="xl:flex">
              <div className="text-gray-500 mr-2">Next Payment: </div>
              <div className="font-semibold">
                {calculateNextPaymentLabel(
                  currentLease.startDate as unknown as string,
                  currentLease.endDate as unknown as string,
                  payments,
                )}
              </div>
            </div>
          </div>
          <hr className="my-4" />
        </div>
        {/* Buttons */}
        <div className="flex flex-wrap justify-end gap-2 w-full">
          <button
            onClick={() => setIsManagerOpen(true)}
            className="bg-white border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50 cursor-pointer"
          >
            <User className="w-5 h-5 mr-2" />
            Manager
          </button>
          <button
            onClick={handleDownloadAgreement}
            className="bg-white border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50 cursor-pointer"
          >
            <Download className="w-5 h-5 mr-2" />
            Download Agreement
          </button>
        </div>
      </div>

      {/* Real Manager Contact Modal */}
      <Dialog open={isManagerOpen} onOpenChange={setIsManagerOpen}>
        <DialogContent className="bg-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Property Manager Details</DialogTitle>
            <DialogDescription>
              Contact your assigned landlord/manager for {property.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50 border border-gray-200">
              <div className="w-11 h-11 rounded-full bg-primary-700 text-white flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <div className="font-semibold text-gray-900">
                  {managerInfo?.name || "Manager details unavailable"}
                </div>
                <div className="text-xs text-gray-500">
                  Authorized Property Manager
                </div>
              </div>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-center gap-2.5 text-gray-700">
                <Mail className="w-4 h-4 text-primary-700 shrink-0" />
                {managerInfo?.email ? (
                  <a
                    href={`mailto:${managerInfo.email}`}
                    className="hover:underline text-primary-700"
                  >
                    {managerInfo.email}
                  </a>
                ) : (
                  <span>Email not provided</span>
                )}
              </div>
              <div className="flex items-center gap-2.5 text-gray-700">
                <Phone className="w-4 h-4 text-primary-700 shrink-0" />
                {managerInfo?.phoneNumber ? (
                  <a
                    href={`tel:${managerInfo.phoneNumber}`}
                    className="hover:underline text-primary-700"
                  >
                    {managerInfo.phoneNumber}
                  </a>
                ) : (
                  <span>Phone number not provided</span>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

const BillingHistory = ({
  payments,
  property,
  currentLease,
  tenantInfo,
}: {
  payments: Payment[];
  property: PropertyWithManager;
  currentLease?: Lease;
  tenantInfo?: { name?: string; email?: string; phoneNumber?: string };
}) => {
  const handleDownloadReceipt = (payment: Payment) => {
    downloadPaymentReceiptPdf({
      payment,
      property: {
        name: property.name,
        location: property.location,
      },
      tenant: {
        name: tenantInfo?.name || currentLease?.tenant?.name,
        email: tenantInfo?.email || currentLease?.tenant?.email,
        phoneNumber:
          tenantInfo?.phoneNumber || currentLease?.tenant?.phoneNumber,
      },
      landlord: property.manager,
    });
  };

  const handleDownloadAll = () => {
    if (!currentLease) return;
    downloadAllReceiptsPdf({
      leaseId: currentLease.id,
      payments,
      property: {
        name: property.name,
        location: property.location,
      },
      tenant: {
        name: tenantInfo?.name || currentLease.tenant?.name,
        email: tenantInfo?.email || currentLease.tenant?.email,
        phoneNumber:
          tenantInfo?.phoneNumber || currentLease.tenant?.phoneNumber,
      },
    });
  };

  return (
    <div className="mt-8 bg-white rounded-xl shadow-md overflow-hidden p-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="text-2xl font-bold mb-1">Billing History</h2>
          <p className="text-sm text-gray-500">
            Download your previous rent receipts, invoices, and Razorpay
            transaction records.
          </p>
        </div>
        <div>
          <button
            onClick={handleDownloadAll}
            disabled={!currentLease || payments.length === 0}
            className="bg-white border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="w-5 h-5 mr-2" />
            <span>Download All</span>
          </button>
        </div>
      </div>
      <hr className="mt-4 mb-1" />
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice & Description</TableHead>
              <TableHead>Method / Txn ID</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-center text-gray-500 py-8"
                >
                  No billing records yet. Pay your first rent above to generate
                  a verified receipt.
                </TableCell>
              </TableRow>
            ) : (
              payments.map((payment) => {
                const isPaid = payment.paymentStatus === "Paid";
                const displayDate = isPaid
                  ? payment.paymentDate
                  : payment.dueDate;
                const displayAmount = isPaid
                  ? payment.amountPaid
                  : payment.amountDue - payment.amountPaid;

                return (
                  <TableRow key={payment.id} className="h-18">
                    <TableCell className="font-medium">
                      <div className="flex items-start gap-2">
                        <FileText className="w-4 h-4 mt-0.5 shrink-0 text-primary-700" />
                        <div>
                          <div>
                            Invoice #{payment.id} —{" "}
                            {new Date(displayDate).toLocaleString("en-IN", {
                              month: "short",
                              year: "numeric",
                            })}
                          </div>
                          <div className="text-xs text-gray-500 font-normal">
                            {payment.description || "Rent Payment"}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {payment.transactionId || payment.paymentMethod ? (
                        <div>
                          <div className="text-sm font-medium text-gray-800">
                            {payment.paymentMethod || "Razorpay"}
                          </div>
                          {payment.transactionId && (
                            <div className="text-[11px] font-mono text-gray-500">
                              {payment.transactionId}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">Pending</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-semibold border whitespace-nowrap ${
                          isPaid
                            ? "bg-green-100 text-green-800 border-green-300"
                            : payment.paymentStatus === "Overdue"
                              ? "bg-red-100 text-red-800 border-red-300"
                              : "bg-yellow-100 text-yellow-800 border-yellow-300"
                        }`}
                      >
                        {isPaid ? (
                          <Check className="w-3.5 h-3.5 inline-block mr-1" />
                        ) : null}
                        {payment.paymentStatus}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">
                        {new Date(displayDate).toLocaleDateString("en-IN")}
                      </div>
                      <div className="text-[11px] text-gray-500">
                        {isPaid ? "Paid on" : "Due date"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold">
                        {formatCurrency(displayAmount, 2)}
                      </div>
                      {!isPaid && (
                        <div className="text-[11px] text-amber-700">Due</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <button
                        onClick={() => handleDownloadReceipt(payment)}
                        className="border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center font-semibold hover:bg-primary-700 hover:text-primary-50 cursor-pointer"
                      >
                        <ArrowDownToLineIcon className="w-4 h-4 mr-1" />
                        Download
                      </button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

const Residence = () => {
  const { id } = useParams();
  const propertyId = Number(id);
  const { data: authUser } = useGetAuthUserQuery();
  const {
    data: property,
    isLoading: propertyLoading,
    error: propertyError,
  } = useGetPropertyQuery(propertyId);

  const { data: leases, isLoading: leasesLoading } = useGetLeasesQuery(
    Number.parseInt(authUser?.cognitoInfo?.userId || "0"),
    { skip: !authUser?.cognitoInfo?.userId },
  );

  const currentLease = leases?.find((lease) => lease.propertyId === propertyId);

  const { data: payments, isLoading: paymentsLoading } = useGetPaymentsQuery(
    currentLease?.id || 0,
    { skip: !currentLease?.id },
  );

  if (propertyLoading || leasesLoading || paymentsLoading) return <Loading />;

  if (!property || propertyError) return <div>Error loading property</div>;

  const tenantInfo = authUser?.userInfo;

  return (
    <div className="dashboard-container">
      <div className="w-full mx-auto">
        <div className="md:flex gap-10">
          {currentLease && (
            <ResidenceCard
              property={property}
              currentLease={currentLease}
              payments={payments || []}
              tenantInfo={tenantInfo}
            />
          )}
          {currentLease && (
            <RentPaymentCard
              currentLease={currentLease}
              property={property}
              payments={payments || []}
              tenantInfo={tenantInfo}
            />
          )}
        </div>
        <BillingHistory
          payments={payments || []}
          property={property}
          currentLease={currentLease}
          tenantInfo={tenantInfo}
        />
      </div>
    </div>
  );
};

export default Residence;