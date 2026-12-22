"use client";

import ApplicationCard from "@/components/ApplicationCard";
import Header from "@/components/Header";
import Loading from "@/components/Loading";
import { downloadLeaseAgreementPdf } from "@/lib/pdf";
import { useGetApplicationsQuery, useGetAuthUserQuery } from "@/state/api";
import { Application } from "@/types/prismaTypes";
import { CircleCheckBig, Clock, Download, XCircle } from "lucide-react";
import React from "react";

const Applications = () => {
  const { data: authUser, isLoading: authLoading } = useGetAuthUserQuery();
  const {
    data: applications,
    isLoading,
    isError,
  } = useGetApplicationsQuery(
    {
      userId: authUser?.cognitoInfo?.userId,
      userType: "tenant",
    },
    {
      skip: !authUser?.cognitoInfo?.userId,
    }
  );

  const handleDownloadAgreement = (application: Application) => {
    if (!application.lease) return;
    downloadLeaseAgreementPdf({
      leaseId: application.lease.id,
      startDate: application.lease.startDate,
      endDate: application.lease.endDate,
      rent: application.lease.rent,
      deposit: application.lease.deposit,
      property: {
        name: application.property.name,
        propertyType: application.property.propertyType,
        beds: application.property.beds,
        baths: application.property.baths,
        squareFeet: application.property.squareFeet,
        isPetsAllowed: application.property.isPetsAllowed,
        isParkingIncluded: application.property.isParkingIncluded,
        location: application.property.location,
        address: application.property.address,
      },
      landlord: {
        name: application.manager?.name || application.property.manager?.name,
        email: application.manager?.email || application.property.manager?.email,
        phoneNumber:
          application.manager?.phoneNumber ||
          application.property.manager?.phoneNumber,
      },
      tenant: {
        name: application.tenant?.name || application.name,
        email: application.tenant?.email || application.email,
        phoneNumber:
          application.tenant?.phoneNumber || application.phoneNumber,
      },
    });
  };

  if (authLoading || isLoading) return <Loading />;
  if (isError || !applications) return <div>Error fetching applications</div>;

  return (
    <div className="dashboard-container">
      <Header
        title="Applications"
        subtitle="Track and manage your property rental applications"
      />
      <div className="w-full">
        {applications.length === 0 ? (
          <p className="text-gray-500">
            You haven&lsquo;t submitted any applications yet.
          </p>
        ) : (
          applications.map((application) => (
            <ApplicationCard
              key={application.id}
              application={application}
              userType="renter"
            >
              <div className="flex flex-wrap justify-between gap-5 w-full pb-4 px-4">
                {application.status === "Approved" ? (
                  <div className="bg-green-100 p-4 text-green-700 grow flex items-center">
                    <CircleCheckBig className="w-5 h-5 mr-2 shrink-0" />
                    {application.lease?.endDate
                      ? `The property is being rented by you until ${new Date(
                          application.lease.endDate
                        ).toLocaleDateString("en-IN")}`
                      : "Your application has been approved."}
                  </div>
                ) : application.status === "Pending" ? (
                  <div className="bg-yellow-100 p-4 text-yellow-700 grow flex items-center">
                    <Clock className="w-5 h-5 mr-2 shrink-0" />
                    Your application is pending approval
                  </div>
                ) : (
                  <div className="bg-red-100 p-4 text-red-700 grow flex items-center">
                    <XCircle className="w-5 h-5 mr-2 shrink-0" />
                    Your application has been denied
                  </div>
                )}

                {application.status === "Approved" && application.lease && (
                  <button
                    onClick={() => handleDownloadAgreement(application)}
                    className={`bg-white border border-gray-300 text-gray-700 py-2 px-4 rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50 cursor-pointer`}
                  >
                    <Download className="w-5 h-5 mr-2" />
                    Download Agreement
                  </button>
                )}
              </div>
            </ApplicationCard>
          ))
        )}
      </div>
    </div>
  );
};

export default Applications;