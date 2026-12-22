import jsPDF from "jspdf";

export interface PdfLocation {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
}

export interface PdfPerson {
  name?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
}

export interface LeaseAgreementPdfData {
  leaseId: number;
  startDate: string | Date;
  endDate: string | Date;
  rent: number;
  deposit: number;
  property: {
    name?: string | null;
    propertyType?: string | null;
    beds?: number | null;
    baths?: number | null;
    squareFeet?: number | null;
    isPetsAllowed?: boolean | null;
    isParkingIncluded?: boolean | null;
    location?: PdfLocation | null;
    address?: string | null;
  };
  landlord: PdfPerson;
  tenant: PdfPerson;
  statusLabel?: string;
}

export interface PdfPaymentRecord {
  id: number;
  leaseId: number;
  amountDue: number;
  amountPaid: number;
  dueDate: string | Date;
  paymentDate: string | Date;
  paymentStatus: string;
  transactionId?: string | null;
  paymentMethod?: string | null;
  description?: string | null;
}

export interface PaymentReceiptPdfData {
  payment: PdfPaymentRecord;
  property: {
    name?: string | null;
    location?: PdfLocation | null;
  };
  tenant: PdfPerson;
  landlord?: PdfPerson;
}

export interface AllReceiptsPdfData {
  leaseId: number;
  payments: PdfPaymentRecord[];
  property: {
    name?: string | null;
    location?: PdfLocation | null;
  };
  tenant: PdfPerson;
}

export interface PropertyTenantSummaryRow {
  leaseId: number;
  tenantName: string;
  tenantEmail: string;
  tenantPhone: string;
  startDate: string | Date;
  endDate: string | Date;
  rent: number;
  deposit: number;
  status: string;
}

export interface PropertyTenantsPdfData {
  propertyId: number;
  propertyName: string;
  location?: PdfLocation | null;
  manager?: PdfPerson;
  rows: PropertyTenantSummaryRow[];
}

const BRAND_DARK: [number, number, number] = [24, 24, 37];
const BRAND_ACCENT: [number, number, number] = [194, 65, 12];
const TEXT_MAIN: [number, number, number] = [31, 41, 55];
const TEXT_MUTED: [number, number, number] = [107, 114, 128];
const BORDER_LIGHT: [number, number, number] = [229, 231, 235];
const BG_SOFT: [number, number, number] = [249, 250, 251];
const GREEN_BG: [number, number, number] = [220, 252, 231];
const GREEN_TEXT: [number, number, number] = [22, 101, 52];
const AMBER_BG: [number, number, number] = [254, 243, 199];
const AMBER_TEXT: [number, number, number] = [146, 64, 14];
const RED_BG: [number, number, number] = [254, 226, 226];
const RED_TEXT: [number, number, number] = [153, 27, 27];

export function formatPdfCurrency(
  amount: number | null | undefined,
  decimals = 0,
): string {
  const num =
    typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
  return `Rs. ${formatted}`;
}

function formatPdfDate(value: string | Date | null | undefined): string {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatAddress(
  location?: PdfLocation | null,
  fallbackAddress?: string | null,
): string {
  if (!location && !fallbackAddress) return "Address not provided";
  const parts = [
    location?.address || fallbackAddress,
    location?.city,
    location?.state,
    location?.postalCode ? `PIN: ${location.postalCode}` : null,
    location?.country || "India",
  ].filter(Boolean);
  return parts.join(", ");
}

function formatPropertyType(type?: string | null): string {
  if (!type) return "Residential";
  return type.replace(/([A-Z])/g, " $1").trim();
}

function drawHeaderBanner(
  doc: jsPDF,
  title: string,
  subtitle: string,
  rightLines: string[],
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...BRAND_DARK);
  doc.rect(0, 0, pageWidth, 34, "F");

  // Accent bar
  doc.setFillColor(...BRAND_ACCENT);
  doc.rect(0, 34, pageWidth, 1.8, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("RENTORA", 15, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(229, 231, 235);
  doc.text(title, 15, 22);
  doc.setFontSize(8.5);
  doc.setTextColor(156, 163, 175);
  doc.text(subtitle, 15, 28);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8.5);
  let ry = 13;
  rightLines.forEach((line, idx) => {
    doc.setFont("helvetica", idx === 0 ? "bold" : "normal");
    doc.text(line, pageWidth - 15, ry, { align: "right" });
    ry += 5.5;
  });
}

function drawSectionHeading(doc: jsPDF, text: string, y: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setTextColor(...BRAND_DARK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text(text.toUpperCase(), 15, y);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.4);
  doc.line(15, y + 2, pageWidth - 15, y + 2);
  return y + 7;
}

function drawFooter(doc: jsPDF, leftText: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const totalPages = doc.getNumberOfPages();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.3);
    doc.line(15, pageHeight - 14, pageWidth - 15, pageHeight - 14);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(leftText, 15, pageHeight - 9);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 15, pageHeight - 9, {
      align: "right",
    });
  }
}

export function downloadLeaseAgreementPdf(data: LeaseAgreementPdfData): void {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 30;
  const agreementRef = `RENTORA-LEASE-${data.leaseId}`;
  const executionDate = formatPdfDate(data.startDate);
  const statusLabel = data.statusLabel || "ACTIVE";

  drawHeaderBanner(
    doc,
    "RESIDENTIAL RENTAL AGREEMENT",
    "Standard 11-Month Indian Residential Leave & License Agreement",
    [
      `Agreement ID: ${agreementRef}`,
      `Execution Date: ${executionDate}`,
      `Status: ${statusLabel}`,
    ],
  );

  let y = 44;

  // Parties Section
  y = drawSectionHeading(doc, "1. Parties to the Agreement", y);

  const cardWidth = (contentWidth - 6) / 2;
  const cardHeight = 29;

  // Landlord Card
  doc.setFillColor(...BG_SOFT);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.roundedRect(15, y, cardWidth, cardHeight, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND_ACCENT);
  doc.text("LANDLORD / PROPERTY MANAGER", 19, y + 6);
  doc.setTextColor(...TEXT_MAIN);
  doc.setFontSize(10);
  doc.text(data.landlord.name || "Not provided", 19, y + 12.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text(`Email: ${data.landlord.email || "Not provided"}`, 19, y + 18.5);
  doc.text(
    `Phone: ${data.landlord.phoneNumber || "Not provided"}`,
    19,
    y + 24,
  );

  // Tenant Card
  const tenantX = 15 + cardWidth + 6;
  doc.setFillColor(...BG_SOFT);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.roundedRect(tenantX, y, cardWidth, cardHeight, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND_ACCENT);
  doc.text("TENANT / LICENSEE", tenantX + 4, y + 6);
  doc.setTextColor(...TEXT_MAIN);
  doc.setFontSize(10);
  doc.text(data.tenant.name || "Not provided", tenantX + 4, y + 12.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text(
    `Email: ${data.tenant.email || "Not provided"}`,
    tenantX + 4,
    y + 18.5,
  );
  doc.text(
    `Phone: ${data.tenant.phoneNumber || "Not provided"}`,
    tenantX + 4,
    y + 24,
  );

  y += cardHeight + 8;

  // Premises Details
  y = drawSectionHeading(doc, "2. Rented Premises Details", y);
  const fullAddress = formatAddress(data.property.location, data.property.address);
  const addressLines = doc.splitTextToSize(fullAddress, contentWidth - 40);
  const premisesBoxHeight = 20 + addressLines.length * 4.5;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.roundedRect(15, y, contentWidth, premisesBoxHeight, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...TEXT_MAIN);
  doc.text(data.property.name || "Residential Property", 19, y + 7);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_MUTED);
  const specs = [
    `Type: ${formatPropertyType(data.property.propertyType)}`,
    data.property.beds != null ? `${data.property.beds} Beds` : null,
    data.property.baths != null ? `${data.property.baths} Baths` : null,
    data.property.squareFeet != null
      ? `${data.property.squareFeet} sq. ft.`
      : null,
  ]
    .filter(Boolean)
    .join("  |  ");
  doc.text(specs, 19, y + 13);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(...TEXT_MAIN);
  doc.text("Address:", 19, y + 19.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...TEXT_MUTED);
  doc.text(addressLines, 36, y + 19.5);

  y += premisesBoxHeight + 8;

  // Financial & Tenure Terms
  y = drawSectionHeading(doc, "3. Financial & Lease Terms", y);
  const moveInTotal = data.rent + data.deposit;

  const termRows: Array<[string, string, boolean?]> = [
    [
      "Lease Tenure (11 Months)",
      `${formatPdfDate(data.startDate)}  to  ${formatPdfDate(data.endDate)}`,
    ],
    ["Monthly Rent (INR)", formatPdfCurrency(data.rent)],
    ["Refundable Security Deposit (INR)", formatPdfCurrency(data.deposit)],
    [
      "Total Move-In Payable (1st Month Rent + Refundable Security Deposit)",
      formatPdfCurrency(moveInTotal),
      true,
    ],
  ];

  termRows.forEach(([label, value, highlight], idx) => {
    const rowH = 8.5;
    if (highlight) {
      doc.setFillColor(243, 244, 246);
    } else if (idx % 2 === 0) {
      doc.setFillColor(255, 255, 255);
    } else {
      doc.setFillColor(...BG_SOFT);
    }
    doc.setDrawColor(...BORDER_LIGHT);
    doc.rect(15, y, contentWidth, rowH, "FD");
    doc.setFont("helvetica", highlight ? "bold" : "normal");
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_MAIN);
    doc.text(label, 19, y + 5.7);
    doc.setFont("helvetica", "bold");
    doc.text(value, pageWidth - 19, y + 5.7, { align: "right" });
    y += rowH;
  });

  y += 8;

  // Dynamic House Rules
  y = drawSectionHeading(doc, "4. House Rules & Standard Clauses", y);

  const petsAllowed = Boolean(data.property.isPetsAllowed);
  const parkingIncluded = Boolean(data.property.isParkingIncluded);

  doc.setFillColor(...(petsAllowed ? GREEN_BG : AMBER_BG));
  doc.roundedRect(15, y, cardWidth, 9, 1.5, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...(petsAllowed ? GREEN_TEXT : AMBER_TEXT));
  doc.text(
    `Pets Policy: ${petsAllowed ? "Pets Allowed" : "No Pets Allowed"}`,
    19,
    y + 5.8,
  );

  doc.setFillColor(...(parkingIncluded ? GREEN_BG : BG_SOFT));
  doc.roundedRect(tenantX, y, cardWidth, 9, 1.5, 1.5, "F");
  doc.setTextColor(...(parkingIncluded ? GREEN_TEXT : TEXT_MUTED));
  doc.text(
    `Parking: ${parkingIncluded ? "Dedicated Parking Included" : "Parking Not Included"}`,
    tenantX + 4,
    y + 5.8,
  );

  y += 14;

  const clauses = [
    "1. Rent Payment Due Date: Monthly rent is payable in advance on or before the 5th day of each calendar month through the Rentora platform (UPI, Card, or Netbanking via Razorpay).",
    "2. Lease Tenure & Renewal: This agreement is valid for a standard 11-month residential period. Any extension or renewal shall be mutually agreed upon in writing prior to expiry.",
    "3. Notice Period: Either party may terminate this agreement prior to expiry by providing at least one (1) calendar month written notice to the other party.",
    "4. Maintenance & Utilities: The Tenant shall pay electricity, water, cooking gas, and broadband charges as per actual consumption. Major structural repairs remain the Landlord's responsibility.",
    "5. Security Deposit Refund: The refundable security deposit shall be returned within 30 days of vacating and handing over keys, subject to deductions for unpaid dues or damage beyond normal wear and tear.",
    "6. Use of Premises: The premises shall be used strictly for residential purposes. Subletting, unlawful activity, or structural alterations without prior written consent from the Landlord are prohibited.",
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_MAIN);

  clauses.forEach((clause) => {
    const lines = doc.splitTextToSize(clause, contentWidth);
    doc.text(lines, 15, y);
    y += lines.length * 4.2 + 2.5;
  });

  y += 6;

  // Signature Block
  if (y > 240) {
    doc.addPage();
    y = 20;
  }
  y = drawSectionHeading(doc, "5. Digital Acceptance & Signatures", y);

  const sigBoxHeight = 28;
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setFillColor(...BG_SOFT);
  doc.roundedRect(15, y, cardWidth, sigBoxHeight, 2, 2, "FD");
  doc.roundedRect(tenantX, y, cardWidth, sigBoxHeight, 2, 2, "FD");

  // Landlord signature
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_MUTED);
  doc.text("FOR LANDLORD / MANAGER", 19, y + 6);
  doc.setDrawColor(156, 163, 175);
  doc.line(19, y + 17, 15 + cardWidth - 6, y + 17);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...TEXT_MAIN);
  doc.text(data.landlord.name || "Authorized Signatory", 19, y + 22);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text(`Accepted via Rentora  |  ${executionDate}`, 19, y + 26);

  // Tenant signature
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_MUTED);
  doc.text("FOR TENANT / LICENSEE", tenantX + 4, y + 6);
  doc.setDrawColor(156, 163, 175);
  doc.line(tenantX + 4, y + 17, tenantX + cardWidth - 6, y + 17);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...TEXT_MAIN);
  doc.text(data.tenant.name || "Tenant", tenantX + 4, y + 22);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text(`Accepted via Rentora  |  ${executionDate}`, tenantX + 4, y + 26);

  drawFooter(
    doc,
    `Generated electronically by Rentora  |  Agreement Ref: ${agreementRef}  |  All amounts in INR (Rs.)`,
  );

  doc.save(`Rentora-Lease-Agreement-${data.leaseId}.pdf`);
}

export function downloadPaymentReceiptPdf(data: PaymentReceiptPdfData): void {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 30;
  const { payment } = data;
  const statusUpper = payment.paymentStatus.toUpperCase();
  const isPaid = payment.paymentStatus === "Paid";

  drawHeaderBanner(
    doc,
    "RENT PAYMENT RECEIPT",
    "Official Electronic Payment Acknowledgement (INR)",
    [
      `Invoice #: INV-${payment.id}`,
      `Lease Ref: RENTORA-LEASE-${payment.leaseId}`,
      `Status: ${statusUpper}`,
    ],
  );

  let y = 46;

  // Highlight amount card
  doc.setFillColor(...(isPaid ? GREEN_BG : AMBER_BG));
  doc.roundedRect(15, y, contentWidth, 24, 2.5, 2.5, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...(isPaid ? GREEN_TEXT : AMBER_TEXT));
  doc.text(isPaid ? "AMOUNT PAID" : "AMOUNT DUE", 21, y + 8);

  doc.setFontSize(18);
  doc.text(
    formatPdfCurrency(isPaid ? payment.amountPaid : payment.amountDue, 2),
    21,
    y + 17.5,
  );

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.text(`STATUS: ${statusUpper}`, pageWidth - 21, y + 9, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.text(
    `Method: ${payment.paymentMethod || (isPaid ? "Razorpay" : "Pending")}`,
    pageWidth - 21,
    y + 15.5,
    { align: "right" },
  );
  if (payment.transactionId) {
    doc.setFontSize(7.5);
    doc.text(
      `Txn ID: ${payment.transactionId}`,
      pageWidth - 21,
      y + 20.5,
      { align: "right" },
    );
  }

  y += 34;

  // Party & property summary
  y = drawSectionHeading(doc, "Receipt Details", y);
  const fullAddress = formatAddress(data.property.location);

  const rows: Array<[string, string]> = [
    ["Invoice Number", `INV-${payment.id}`],
    ["Lease Reference", `RENTORA-LEASE-${payment.leaseId}`],
    ["Property", data.property.name || "Residential Property"],
    ["Property Address", fullAddress],
    ["Received From (Tenant)", data.tenant.name || "Not provided"],
    ["Tenant Email", data.tenant.email || "Not provided"],
    [
      "Description",
      payment.description || `Rent Payment (Invoice #${payment.id})`,
    ],
    ["Due Date", formatPdfDate(payment.dueDate)],
    [
      "Payment Date",
      isPaid || payment.amountPaid > 0
        ? formatPdfDate(payment.paymentDate)
        : "Not paid yet",
    ],
    [
      "Payment Method",
      payment.paymentMethod || (isPaid ? "Razorpay" : "Pending"),
    ],
    [
      "Razorpay Transaction ID",
      payment.transactionId || "N/A",
    ],
    ["Total Amount Due", formatPdfCurrency(payment.amountDue, 2)],
    ["Total Amount Paid", formatPdfCurrency(payment.amountPaid, 2)],
  ];

  rows.forEach(([label, value], idx) => {
    const wrapped = doc.splitTextToSize(value, contentWidth - 65);
    const rowH = Math.max(8.5, wrapped.length * 4.5 + 4);
    doc.setFillColor(idx % 2 === 0 ? 255 : 249, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 251);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.rect(15, y, contentWidth, rowH, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(label, 19, y + 5.7);
    doc.setFont("helvetica", idx >= rows.length - 2 ? "bold" : "normal");
    doc.setTextColor(...TEXT_MAIN);
    doc.text(wrapped, 78, y + 5.7);
    y += rowH;
  });

  y += 12;

  doc.setFillColor(...BG_SOFT);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.roundedRect(15, y, contentWidth, 16, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_MAIN);
  doc.text("Security & Verification Note", 19, y + 6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_MUTED);
  doc.text(
    payment.transactionId
      ? "This payment was cryptographically verified on the server using Razorpay HMAC-SHA256 signature verification."
      : "This document represents a pending rent invoice. Please complete payment online via Razorpay to receive a verified receipt.",
    19,
    y + 11.5,
  );

  drawFooter(
    doc,
    `Generated electronically by Rentora  |  Invoice INV-${payment.id}  |  All amounts in INR (Rs.)`,
  );

  doc.save(`Rentora-Receipt-Invoice-${payment.id}.pdf`);
}

export function downloadAllReceiptsPdf(data: AllReceiptsPdfData): void {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 30;
  const totalPaid = data.payments.reduce(
    (sum, p) => sum + (p.amountPaid || 0),
    0,
  );
  const totalPending = data.payments.reduce(
    (sum, p) => sum + Math.max(0, (p.amountDue || 0) - (p.amountPaid || 0)),
    0,
  );

  drawHeaderBanner(
    doc,
    "RENT PAYMENT STATEMENT",
    `Complete Billing History for RENTORA-LEASE-${data.leaseId}`,
    [
      `Records: ${data.payments.length}`,
      `Generated: ${formatPdfDate(new Date())}`,
    ],
  );

  let y = 44;

  // Summary strip
  doc.setFillColor(...BG_SOFT);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.roundedRect(15, y, contentWidth, 22, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...TEXT_MAIN);
  doc.text(data.property.name || "Residential Property", 19, y + 7);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_MUTED);
  doc.text(
    `Tenant: ${data.tenant.name || "N/A"} (${data.tenant.email || "N/A"})`,
    19,
    y + 13,
  );
  doc.text(formatAddress(data.property.location), 19, y + 18.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...GREEN_TEXT);
  doc.text(
    `Total Paid: ${formatPdfCurrency(totalPaid, 2)}`,
    pageWidth - 19,
    y + 8,
    { align: "right" },
  );
  doc.setTextColor(...(totalPending > 0 ? RED_TEXT : TEXT_MUTED));
  doc.text(
    `Pending: ${formatPdfCurrency(totalPending, 2)}`,
    pageWidth - 19,
    y + 15,
    { align: "right" },
  );

  y += 30;
  y = drawSectionHeading(doc, "Billing History", y);

  // Table header
  const drawTableHeader = () => {
    doc.setFillColor(...BRAND_DARK);
    doc.rect(15, y, contentWidth, 8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text("INVOICE", 17, y + 5.2);
    doc.text("DESCRIPTION", 33, y + 5.2);
    doc.text("METHOD / TXN", 95, y + 5.2);
    doc.text("DATE", 132, y + 5.2);
    doc.text("STATUS", 155, y + 5.2);
    doc.text("AMOUNT", pageWidth - 17, y + 5.2, { align: "right" });
    y += 8;
  };

  drawTableHeader();

  if (data.payments.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_MUTED);
    doc.text("No payment records found for this lease.", 19, y + 10);
  } else {
    data.payments.forEach((p, idx) => {
      const descLines = doc.splitTextToSize(
        p.description || `Rent Invoice #${p.id}`,
        58,
      );
      const txnText = p.transactionId
        ? `${p.paymentMethod || "Razorpay"}\n${p.transactionId}`
        : p.paymentMethod || "-";
      const txnLines = doc.splitTextToSize(txnText, 35);
      const maxLines = Math.max(descLines.length, txnLines.length);
      const rowH = Math.max(10, maxLines * 3.8 + 4);

      if (y + rowH > 272) {
        doc.addPage();
        y = 20;
        drawTableHeader();
      }

      doc.setFillColor(
        idx % 2 === 0 ? 255 : 249,
        idx % 2 === 0 ? 255 : 250,
        idx % 2 === 0 ? 255 : 251,
      );
      doc.setDrawColor(...BORDER_LIGHT);
      doc.rect(15, y, contentWidth, rowH, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(...TEXT_MAIN);
      doc.text(`#${p.id}`, 17, y + 5.2);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.text(descLines, 33, y + 5.2);
      doc.setTextColor(...TEXT_MUTED);
      doc.text(txnLines, 95, y + 5.2);
      doc.text(
        formatPdfDate(p.paymentStatus === "Paid" ? p.paymentDate : p.dueDate),
        132,
        y + 5.2,
      );

      doc.setFont("helvetica", "bold");
      doc.setTextColor(
        ...(p.paymentStatus === "Paid"
          ? GREEN_TEXT
          : p.paymentStatus === "Overdue"
            ? RED_TEXT
            : AMBER_TEXT),
      );
      doc.text(p.paymentStatus, 155, y + 5.2);

      doc.setTextColor(...TEXT_MAIN);
      const displayAmt = p.paymentStatus === "Paid" ? p.amountPaid : p.amountDue;
      doc.text(formatPdfCurrency(displayAmt, 2), pageWidth - 17, y + 5.2, {
        align: "right",
      });

      y += rowH;
    });
  }

  drawFooter(
    doc,
    `Generated electronically by Rentora  |  Lease Statement RENTORA-LEASE-${data.leaseId}  |  All amounts in INR (Rs.)`,
  );

  doc.save(`Rentora-Payment-Statement-Lease-${data.leaseId}.pdf`);
}

export function downloadPropertyTenantsPdf(data: PropertyTenantsPdfData): void {
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 30;
  const totalMonthlyRent = data.rows.reduce((sum, r) => sum + r.rent, 0);

  drawHeaderBanner(
    doc,
    "PROPERTY TENANTS & LEASES SUMMARY",
    data.propertyName,
    [
      `Property ID: #${data.propertyId}`,
      `Active Leases: ${data.rows.length}`,
      `Generated: ${formatPdfDate(new Date())}`,
    ],
  );

  let y = 44;

  doc.setFillColor(...BG_SOFT);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.roundedRect(15, y, contentWidth, 16, 2, 2, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text(`Address: ${formatAddress(data.location)}`, 19, y + 6.5);
  doc.text(
    `Manager: ${data.manager?.name || "N/A"} (${data.manager?.email || "N/A"} | ${data.manager?.phoneNumber || "N/A"})`,
    19,
    y + 12,
  );
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...BRAND_DARK);
  doc.text(
    `Total Monthly Rent Roll: ${formatPdfCurrency(totalMonthlyRent)}`,
    pageWidth - 19,
    y + 9.5,
    { align: "right" },
  );

  y += 24;

  const drawHeader = () => {
    doc.setFillColor(...BRAND_DARK);
    doc.rect(15, y, contentWidth, 8.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text("LEASE", 18, y + 5.6);
    doc.text("TENANT", 38, y + 5.6);
    doc.text("CONTACT", 98, y + 5.6);
    doc.text("LEASE PERIOD", 155, y + 5.6);
    doc.text("RENT", 215, y + 5.6);
    doc.text("DEPOSIT", 240, y + 5.6);
    doc.text("STATUS", pageWidth - 18, y + 5.6, { align: "right" });
    y += 8.5;
  };

  drawHeader();

  if (data.rows.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_MUTED);
    doc.text("No active tenants or leases for this property.", 18, y + 10);
  } else {
    data.rows.forEach((row, idx) => {
      const rowH = 12;
      if (y + rowH > 190) {
        doc.addPage();
        y = 20;
        drawHeader();
      }

      doc.setFillColor(
        idx % 2 === 0 ? 255 : 249,
        idx % 2 === 0 ? 255 : 250,
        idx % 2 === 0 ? 255 : 251,
      );
      doc.setDrawColor(...BORDER_LIGHT);
      doc.rect(15, y, contentWidth, rowH, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(...TEXT_MAIN);
      doc.text(`#${row.leaseId}`, 18, y + 7);
      doc.text(row.tenantName, 38, y + 5.5);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...TEXT_MUTED);
      doc.text(row.tenantEmail, 38, y + 9.5);
      doc.text(row.tenantPhone || "Not provided", 98, y + 7);
      doc.text(
        `${formatPdfDate(row.startDate)} - ${formatPdfDate(row.endDate)}`,
        155,
        y + 7,
      );
      doc.setTextColor(...TEXT_MAIN);
      doc.text(formatPdfCurrency(row.rent), 215, y + 7);
      doc.text(formatPdfCurrency(row.deposit), 240, y + 7);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(
        ...(row.status === "Paid"
          ? GREEN_TEXT
          : row.status === "Pending"
            ? AMBER_TEXT
            : RED_TEXT),
      );
      doc.text(row.status, pageWidth - 18, y + 7, { align: "right" });
      y += rowH;
    });
  }

  drawFooter(
    doc,
    `Generated electronically by Rentora  |  Property #${data.propertyId} Tenants Summary  |  All amounts in INR (Rs.)`,
  );

  doc.save(`Rentora-Tenants-Summary-Property-${data.propertyId}.pdf`);
}
