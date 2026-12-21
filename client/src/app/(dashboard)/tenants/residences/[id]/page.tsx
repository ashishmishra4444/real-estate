"use client";

import Loading from "@/components/Loading";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";
import {
  useGetAuthUserQuery,
  useGetLeasesQuery,
  useGetPaymentsQuery,
  useGetPropertyQuery,
} from "@/state/api";
import { Lease, Payment, Property } from "@/types/prismaTypes";
import {
  ArrowDownToLineIcon,
  Check,
  CreditCard,
  Download,
  FileText,
  MapPin,
  ShieldCheck,
  User,
} from "lucide-react";
import Image from "next/image";
import { useParams } from "next/navigation";
import React, { useState } from "react";

const calculateNextPaymentDate = (startDate: string, endDate: string): string => {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const today = new Date();

  if (Number.isNaN(start.getTime())) return "N/A";
  if (!Number.isNaN(end.getTime()) && today > end) return "Lease Ended";

  const nextPayment = new Date(start);
  while (nextPayment <= today) {
    nextPayment.setMonth(nextPayment.getMonth() + 1);
  }

  if (!Number.isNaN(end.getTime()) && nextPayment > end) {
    return "All Paid";
  }

  return nextPayment.toLocaleDateString("en-IN");
};

const PaymentMethod = () => {
  return (
    <div className="bg-white rounded-xl shadow-md overflow-hidden p-6 mt-10 md:mt-0 flex-1 flex flex-col justify-between">
      <div>
        <h2 className="text-2xl font-bold mb-2">Payment Method</h2>
        <p className="text-sm text-gray-500 mb-5">
          Online rent payments in INR (₹) via UPI, Cards, and Net Banking.
        </p>
        <div className="border border-dashed border-primary-300 bg-gray-50 rounded-xl p-6 flex items-start gap-4">
          <div className="w-12 h-12 rounded-lg bg-primary-700 text-white flex items-center justify-center shrink-0">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="text-base font-semibold text-primary-900">
                No payment method saved yet
              </h3>
              <span className="text-xs font-medium bg-amber-100 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full">
                Coming in Phase 3
              </span>
            </div>
            <p className="text-sm text-gray-600 leading-relaxed">
              Razorpay / Stripe test-mode checkout, automatic monthly receipts,
              and saved payment options will be enabled here in Phase 3.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2 text-xs text-gray-500">
        <ShieldCheck className="w-4 h-4 text-green-600 shrink-0" />
        <span>All future transactions will be processed securely in ₹ INR.</span>
      </div>
    </div>
  );
};

const ResidenceCard = ({
  property,
  currentLease,
}: {
  property: Property;
  currentLease: Lease;
}) => {
  const [imgSrc, setImgSrc] = useState(
    property.photoUrls?.[0] || "/placeholder.jpg"
  );

  return (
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
              Active Lease
            </div>

            <h2 className="text-2xl font-bold my-2 truncate">{property.name}</h2>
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
              {calculateNextPaymentDate(
                currentLease.startDate as unknown as string,
                currentLease.endDate as unknown as string
              )}
            </div>
          </div>
        </div>
        <hr className="my-4" />
      </div>
      {/* Buttons */}
      <div className="flex justify-end gap-2 w-full">
        <button className="bg-white border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50 cursor-pointer">
          <User className="w-5 h-5 mr-2" />
          Manager
        </button>
        <button className="bg-white border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50 cursor-pointer">
          <Download className="w-5 h-5 mr-2" />
          Download Agreement
        </button>
      </div>
    </div>
  );
};

const BillingHistory = ({ payments }: { payments: Payment[] }) => {
  return (
    <div className="mt-8 bg-white rounded-xl shadow-md overflow-hidden p-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold mb-1">Billing History</h2>
          <p className="text-sm text-gray-500">
            Download your previous rent receipts and payment details.
          </p>
        </div>
        <div>
          <button className="bg-white border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50 cursor-pointer">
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
              <TableHead>Invoice</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Billing Date</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.map((payment) => (
              <TableRow key={payment.id} className="h-16">
                <TableCell className="font-medium">
                  <div className="flex items-center">
                    <FileText className="w-4 h-4 mr-2" />
                    Invoice #{payment.id} -{" "}
                    {new Date(payment.paymentDate).toLocaleString("en-IN", {
                      month: "short",
                      year: "numeric",
                    })}
                  </div>
                </TableCell>
                <TableCell>
                  <span
                    className={`px-2 py-1 rounded-full text-xs font-semibold border ${
                      payment.paymentStatus === "Paid"
                        ? "bg-green-100 text-green-800 border-green-300"
                        : payment.paymentStatus === "Overdue"
                          ? "bg-red-100 text-red-800 border-red-300"
                          : "bg-yellow-100 text-yellow-800 border-yellow-300"
                    }`}
                  >
                    {payment.paymentStatus === "Paid" ? (
                      <Check className="w-4 h-4 inline-block mr-1" />
                    ) : null}
                    {payment.paymentStatus}
                  </span>
                </TableCell>
                <TableCell>
                  {new Date(payment.paymentDate).toLocaleDateString("en-IN")}
                </TableCell>
                <TableCell>{formatCurrency(payment.amountPaid, 2)}</TableCell>
                <TableCell>
                  <button className="border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center font-semibold hover:bg-primary-700 hover:text-primary-50 cursor-pointer">
                    <ArrowDownToLineIcon className="w-4 h-4 mr-1" />
                    Download
                  </button>
                </TableCell>
              </TableRow>
            ))}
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
    { skip: !authUser?.cognitoInfo?.userId }
  );

  const currentLease = leases?.find((lease) => lease.propertyId === propertyId);

  const { data: payments, isLoading: paymentsLoading } = useGetPaymentsQuery(
    currentLease?.id || 0,
    { skip: !currentLease?.id }
  );

  if (propertyLoading || leasesLoading || paymentsLoading) return <Loading />;

  if (!property || propertyError) return <div>Error loading property</div>;

  return (
    <div className="dashboard-container">
      <div className="w-full mx-auto">
        <div className="md:flex gap-10">
          {currentLease && (
            <ResidenceCard property={property} currentLease={currentLease} />
          )}
          <PaymentMethod />
        </div>
        <BillingHistory payments={payments || []} />
      </div>
    </div>
  );
};

export default Residence;