"use client";

import Header from "@/components/Header";
import Loading from "@/components/Loading";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  downloadLeaseAgreementPdf,
  downloadPropertyTenantsPdf,
} from "@/lib/pdf";
import {
  useGetPaymentsQuery,
  useGetPropertyLeasesQuery,
  useGetPropertyQuery,
} from "@/state/api";
import { formatCurrency } from "@/lib/utils";
import { Lease, Payment, Property } from "@/types/prismaTypes";
import { ArrowDownToLine, ArrowLeft, Check, Download } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import React, { useCallback, useEffect, useState } from "react";

type PropertyWithManager = Property & {
  manager?: {
    name: string;
    email: string;
    phoneNumber: string;
  };
};

const getCurrentMonthPaymentStatus = (
  payments: Payment[] | undefined,
  leaseId: number,
) => {
  const currentDate = new Date();
  const currentMonthPayment = payments?.find(
    (payment) =>
      payment.leaseId === leaseId &&
      new Date(payment.dueDate).getMonth() === currentDate.getMonth() &&
      new Date(payment.dueDate).getFullYear() === currentDate.getFullYear(),
  );
  if (currentMonthPayment) {
    return currentMonthPayment.paymentStatus;
  }

  const pendingPayment = payments?.find(
    (payment) =>
      payment.leaseId === leaseId &&
      (payment.paymentStatus === "Pending" ||
        payment.paymentStatus === "Overdue" ||
        payment.paymentStatus === "PartiallyPaid"),
  );
  return pendingPayment?.paymentStatus || "Not Paid";
};

const TenantLeaseRow = ({
  lease,
  property,
  onStatusResolved,
}: {
  lease: Lease;
  property?: PropertyWithManager;
  onStatusResolved: (leaseId: number, status: string) => void;
}) => {
  const { data: payments, isLoading } = useGetPaymentsQuery(lease.id);
  const paymentStatus = isLoading
    ? "Loading..."
    : getCurrentMonthPaymentStatus(payments, lease.id);

  useEffect(() => {
    if (!isLoading) {
      onStatusResolved(lease.id, paymentStatus);
    }
  }, [isLoading, lease.id, paymentStatus, onStatusResolved]);

  const handleDownloadAgreement = () => {
    const resolvedProperty = property || lease.property;
    const managerInfo = property?.manager || lease.property?.manager;

    downloadLeaseAgreementPdf({
      leaseId: lease.id,
      startDate: lease.startDate,
      endDate: lease.endDate,
      rent: lease.rent,
      deposit: lease.deposit,
      property: {
        name: resolvedProperty?.name,
        propertyType: resolvedProperty?.propertyType,
        beds: resolvedProperty?.beds,
        baths: resolvedProperty?.baths,
        squareFeet: resolvedProperty?.squareFeet,
        isPetsAllowed: resolvedProperty?.isPetsAllowed,
        isParkingIncluded: resolvedProperty?.isParkingIncluded,
        location: resolvedProperty?.location,
      },
      landlord: {
        name: managerInfo?.name,
        email: managerInfo?.email,
        phoneNumber: managerInfo?.phoneNumber,
      },
      tenant: {
        name: lease.tenant.name,
        email: lease.tenant.email,
        phoneNumber: lease.tenant.phoneNumber,
      },
    });
  };

  return (
    <TableRow className="h-24">
      <TableCell>
        <div className="flex items-center space-x-3">
          <Image
            src="/landing-i1.png"
            alt={lease.tenant.name}
            width={40}
            height={40}
            className="rounded-full"
          />
          <div>
            <div className="font-semibold">{lease.tenant.name}</div>
            <div className="text-sm text-gray-500">{lease.tenant.email}</div>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <div>{new Date(lease.startDate).toLocaleDateString("en-IN")} -</div>
        <div>{new Date(lease.endDate).toLocaleDateString("en-IN")}</div>
      </TableCell>
      <TableCell>{formatCurrency(lease.rent)}</TableCell>
      <TableCell>
        <span
          className={`px-2 py-1 rounded-full text-xs font-semibold border ${
            paymentStatus === "Paid"
              ? "bg-green-100 text-green-800 border-green-300"
              : paymentStatus === "Pending" ||
                  paymentStatus === "PartiallyPaid"
                ? "bg-yellow-100 text-yellow-800 border-yellow-300"
                : paymentStatus === "Loading..."
                  ? "bg-gray-100 text-gray-600 border-gray-300"
                  : "bg-red-100 text-red-800 border-red-300"
          }`}
        >
          {paymentStatus === "Paid" && (
            <Check className="w-4 h-4 inline-block mr-1" />
          )}
          {paymentStatus}
        </span>
      </TableCell>
      <TableCell>{lease.tenant.phoneNumber || "Not provided"}</TableCell>
      <TableCell>
        <button
          onClick={handleDownloadAgreement}
          className={`border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center font-semibold hover:bg-primary-700 hover:text-primary-50 cursor-pointer`}
        >
          <ArrowDownToLine className="w-4 h-4 mr-1" />
          Download Agreement
        </button>
      </TableCell>
    </TableRow>
  );
};

const PropertyTenants = () => {
  const { id } = useParams();
  const propertyId = Number(id);
  const [statusesByLeaseId, setStatusesByLeaseId] = useState<
    Record<number, string>
  >({});

  const { data: property, isLoading: propertyLoading } =
    useGetPropertyQuery(propertyId);
  const { data: leases, isLoading: leasesLoading } =
    useGetPropertyLeasesQuery(propertyId);

  const handleStatusResolved = useCallback(
    (leaseId: number, status: string) => {
      setStatusesByLeaseId((prev) =>
        prev[leaseId] === status ? prev : { ...prev, [leaseId]: status },
      );
    },
    [],
  );

  const handleDownloadAll = () => {
    if (!property || !leases || leases.length === 0) return;
    downloadPropertyTenantsPdf({
      propertyId: property.id,
      propertyName: property.name,
      location: property.location,
      manager: property.manager,
      rows: leases.map((lease) => ({
        leaseId: lease.id,
        tenantName: lease.tenant.name,
        tenantEmail: lease.tenant.email,
        tenantPhone: lease.tenant.phoneNumber || "",
        startDate: lease.startDate,
        endDate: lease.endDate,
        rent: lease.rent,
        deposit: lease.deposit,
        status: statusesByLeaseId[lease.id] || "Pending",
      })),
    });
  };

  if (propertyLoading || leasesLoading) return <Loading />;

  return (
    <div className="dashboard-container">
      {/* Back to properties page */}
      <Link
        href="/managers/properties"
        className="flex items-center mb-4 hover:text-primary-500"
        scroll={false}
      >
        <ArrowLeft className="w-4 h-4 mr-2" />
        <span>Back to Properties</span>
      </Link>

      <Header
        title={property?.name || "My Property"}
        subtitle="Manage tenants and leases for this property"
      />

      <div className="w-full space-y-6">
        <div className="mt-8 bg-white rounded-xl shadow-md overflow-hidden p-6">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
            <div>
              <h2 className="text-2xl font-bold mb-1">Tenants Overview</h2>
              <p className="text-sm text-gray-500">
                Manage and view all tenants for this property.
              </p>
            </div>
            <div>
              <button
                onClick={handleDownloadAll}
                disabled={!leases || leases.length === 0}
                className={`bg-white border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer`}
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
                  <TableHead>Tenant</TableHead>
                  <TableHead>Lease Period</TableHead>
                  <TableHead>Monthly Rent</TableHead>
                  <TableHead>Current Month Status</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leases && leases.length > 0 ? (
                  leases.map((lease) => (
                    <TenantLeaseRow
                      key={lease.id}
                      lease={lease}
                      property={property}
                      onStatusResolved={handleStatusResolved}
                    />
                  ))
                ) : (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="text-center text-gray-500 py-8"
                    >
                      No active tenants or leases for this property yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PropertyTenants;