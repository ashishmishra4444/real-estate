"use client";

import ApplicationCard from "@/components/ApplicationCard";
import Header from "@/components/Header";
import Loading from "@/components/Loading";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { downloadLeaseAgreementPdf } from "@/lib/pdf";
import {
  useGetApplicationsQuery,
  useGetAuthUserQuery,
  useUpdateApplicationStatusMutation,
} from "@/state/api";
import { Application } from "@/types/prismaTypes";
import { CircleCheckBig, Download, File, Hospital } from "lucide-react";
import Link from "next/link";
import React, { useState } from "react";

const Applications = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const [activeTab, setActiveTab] = useState("all");
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const {
    data: applications,
    isLoading,
    isError,
  } = useGetApplicationsQuery(
    {
      userId: authUser?.cognitoInfo?.userId,
      userType: "manager",
    },
    {
      skip: !authUser?.cognitoInfo?.userId,
    }
  );

  const [updateApplicationStatus] = useUpdateApplicationStatusMutation();

  const handleStatusChange = async (id: number, status: string) => {
    if (updatingId === id) return;
    setUpdatingId(id);
    try {
      await updateApplicationStatus({ id, status }).unwrap();
    } finally {
      setUpdatingId(null);
    }
  };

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
        name:
          application.manager?.name ||
          application.property.manager?.name ||
          authUser?.userInfo?.name,
        email:
          application.manager?.email ||
          application.property.manager?.email ||
          authUser?.userInfo?.email,
        phoneNumber:
          application.manager?.phoneNumber ||
          application.property.manager?.phoneNumber ||
          authUser?.userInfo?.phoneNumber,
      },
      tenant: {
        name: application.tenant?.name || application.name,
        email: application.tenant?.email || application.email,
        phoneNumber:
          application.tenant?.phoneNumber || application.phoneNumber,
      },
    });
  };

  if (isLoading) return <Loading />;
  if (isError || !applications) return <div>Error fetching applications</div>;

  const filteredApplications = applications?.filter((application) => {
    if (activeTab === "all") return true;
    return application.status.toLowerCase() === activeTab;
  });

  return (
    <div className="dashboard-container">
      <Header
        title="Applications"
        subtitle="View and manage applications for your properties"
      />
      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="w-full my-5"
      >
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="all" className="cursor-pointer">All</TabsTrigger>
          <TabsTrigger value="pending" className="cursor-pointer">Pending</TabsTrigger>
          <TabsTrigger value="approved" className="cursor-pointer">Approved</TabsTrigger>
          <TabsTrigger value="denied" className="cursor-pointer">Denied</TabsTrigger>
        </TabsList>
        {["all", "pending", "approved", "denied"].map((tab) => (
          <TabsContent key={tab} value={tab} className="mt-5 w-full">
            {filteredApplications
              .filter(
                (application) =>
                  tab === "all" || application.status.toLowerCase() === tab
              )
              .map((application) => (
                <ApplicationCard
                  key={application.id}
                  application={application}
                  userType="manager"
                >
                  <div className="flex flex-wrap justify-between gap-5 w-full pb-4 px-4">
                    {/* Colored Section Status */}
                    <div
                      className={`p-4 text-green-700 grow ${application.status === "Approved"
                          ? "bg-green-100"
                          : application.status === "Denied"
                            ? "bg-red-100"
                            : "bg-yellow-100"
                        }`}
                    >
                      <div className="flex flex-wrap items-center">
                        <File className="w-5 h-5 mr-2 shrink-0" />
                        <span className="mr-2">
                          Application submitted on{" "}
                          {new Date(
                            application.applicationDate
                          ).toLocaleDateString("en-IN")}
                          .
                        </span>
                        <CircleCheckBig className="w-5 h-5 mr-2 shrink-0" />
                        <span
                          className={`font-semibold ${application.status === "Approved"
                              ? "text-green-800"
                              : application.status === "Denied"
                                ? "text-red-800"
                                : "text-yellow-800"
                            }`}
                        >
                          {application.status === "Approved" &&
                            "This application has been approved."}
                          {application.status === "Denied" &&
                            "This application has been denied."}
                          {application.status === "Pending" &&
                            "This application is pending review."}
                        </span>
                      </div>
                    </div>

                    {/* Right Buttons */}
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/managers/properties/${application.property.id}`}
                        className={`bg-white border border-gray-300 text-gray-700 py-2 px-4 
                          rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50`}
                      >
                        <Hospital className="w-5 h-5 mr-2" />
                        Property Details
                      </Link>
                      {application.status === "Approved" && application.lease && (
                        <button
                          onClick={() => handleDownloadAgreement(application)}
                          className={`bg-white border border-gray-300 text-gray-700 py-2 px-4
                          rounded-md flex items-center justify-center hover:bg-primary-700 hover:text-primary-50 cursor-pointer`}
                        >
                          <Download className="w-5 h-5 mr-2" />
                          Download Agreement
                        </button>
                      )}
                      {application.status === "Pending" && (
                        <>
                          <button
                            disabled={updatingId === application.id}
                            className="px-4 py-2 text-sm text-white bg-green-600 rounded hover:bg-green-500 disabled:opacity-60 cursor-pointer"
                            onClick={() =>
                              handleStatusChange(application.id, "Approved")
                            }
                          >
                            {updatingId === application.id ? "Approving..." : "Approve"}
                          </button>
                          <button
                            disabled={updatingId === application.id}
                            className="px-4 py-2 text-sm text-white bg-red-600 rounded hover:bg-red-500 disabled:opacity-60 cursor-pointer"
                            onClick={() =>
                              handleStatusChange(application.id, "Denied")
                            }
                          >
                            Deny
                          </button>
                        </>
                      )}
                      {application.status === "Denied" && (
                        <a
                          href={`mailto:${application.email || application.tenant?.email || ""}`}
                          className={`bg-gray-800 text-white py-2 px-4 rounded-md flex items-center
                          justify-center hover:bg-secondary-500 hover:text-primary-50 cursor-pointer`}
                        >
                          Contact User
                        </a>
                      )}
                    </div>
                  </div>
                </ApplicationCard>
              ))}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
};

export default Applications;