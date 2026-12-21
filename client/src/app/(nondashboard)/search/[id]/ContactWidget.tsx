import { Button } from "@/components/ui/button";
import {
  useGetApplicationsQuery,
  useGetAuthUserQuery,
  useGetPropertyQuery,
} from "@/state/api";
import { getLanguagesForState } from "@/lib/constants";
import { Phone } from "lucide-react";
import { useRouter } from "next/navigation";
import React from "react";

const ContactWidget = ({ onOpenModal, propertyId }: ContactWidgetProps) => {
  const { data: authUser } = useGetAuthUserQuery();
  const { data: property } = useGetPropertyQuery(propertyId);
  const router = useRouter();

  const isTenant = authUser?.userRole?.toString().toLowerCase() === "tenant";
  const isManager = authUser?.userRole?.toString().toLowerCase() === "manager";

  const { data: applications } = useGetApplicationsQuery(
    {
      userId: authUser?.cognitoInfo?.userId,
      userType: "tenant",
    },
    {
      skip: !authUser?.cognitoInfo?.userId || !isTenant,
    }
  );

  const propertyApplications =
    applications?.filter((app) => app.propertyId === propertyId) || [];

  const approvedApplication = propertyApplications.find(
    (app) => app.status === "Approved"
  );
  const pendingApplication = propertyApplications.find(
    (app) => app.status === "Pending"
  );
  const hasDeniedApplication =
    !approvedApplication &&
    !pendingApplication &&
    propertyApplications.some((app) => app.status === "Denied");

  const handleButtonClick = () => {
    if (!authUser) {
      router.push("/signin");
      return;
    }

    if (approvedApplication) {
      router.push(`/tenants/residences/${propertyId}`);
      return;
    }

    if (pendingApplication || isManager) {
      return;
    }

    onOpenModal();
  };

  let buttonLabel = "Sign In to Apply";
  let isDisabled = false;
  let statusNote: string | null = null;

  if (authUser) {
    if (isManager) {
      buttonLabel = "Manager Accounts Cannot Apply";
      isDisabled = true;
    } else if (approvedApplication) {
      buttonLabel = "Already Rented — View Residence";
      statusNote = "Your application for this property has been approved.";
    } else if (pendingApplication) {
      buttonLabel = "Application Pending";
      isDisabled = true;
      statusNote = "Your application is currently under review by the manager.";
    } else if (hasDeniedApplication) {
      buttonLabel = "Reapply";
      statusNote = "Your previous application was denied.";
    } else {
      buttonLabel = "Submit Application";
    }
  }

  const managerName = property?.manager?.name || "Property Manager";
  const managerPhone = property?.manager?.phoneNumber;

  return (
    <div className="bg-white border border-primary-200 rounded-2xl p-7 h-fit min-w-75">
      {/* Contact Property */}
      <div className="flex items-center gap-4 mb-4 border border-primary-200 p-4 rounded-xl">
        <div className="flex items-center p-4 bg-primary-900 rounded-full shrink-0">
          <Phone className="text-primary-50" size={15} />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-gray-500">Contact {managerName}</p>
          {managerPhone ? (
            <a
              href={`tel:${managerPhone.replace(/\s+/g, "")}`}
              className="text-lg font-bold text-primary-800 hover:underline block truncate"
            >
              {managerPhone}
            </a>
          ) : (
            <div className="text-base font-semibold text-gray-600">
              Phone not provided
            </div>
          )}
        </div>
      </div>
      <Button
        className={`w-full text-white ${
          approvedApplication
            ? "bg-green-700 hover:bg-green-600 cursor-pointer"
            : isDisabled
              ? "bg-gray-400 hover:bg-gray-400 cursor-not-allowed"
              : "bg-primary-700 hover:bg-primary-600 cursor-pointer"
        }`}
        disabled={isDisabled}
        onClick={handleButtonClick}
      >
        {buttonLabel}
      </Button>
      {statusNote && (
        <p className="text-xs text-gray-500 mt-2 text-center">{statusNote}</p>
      )}

      <hr className="my-4" />
      <div className="text-sm">
        <div className="text-primary-600 mb-1">
          Languages: {getLanguagesForState(property?.location?.state)}.
        </div>
        <div className="text-primary-600">
          Open by appointment on Monday - Sunday (9:00 AM - 7:00 PM IST)
        </div>
      </div>
    </div>
  );
};

export default ContactWidget;