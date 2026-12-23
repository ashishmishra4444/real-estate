import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
} from "@google/genai";
import { Prisma, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const VALID_PROPERTY_TYPES = [
  "Rooms",
  "Tinyhouse",
  "Apartment",
  "Villa",
  "Townhouse",
  "Cottage",
] as const;

const VALID_AMENITIES = [
  "WasherDryer",
  "AirConditioning",
  "Dishwasher",
  "HighSpeedInternet",
  "HardwoodFloors",
  "WalkInClosets",
  "Microwave",
  "Refrigerator",
  "Pool",
  "Gym",
  "Parking",
  "PetsAllowed",
  "WiFi",
] as const;

// Maps common alternate city spellings to the exact names stored in PostgreSQL
const CITY_ALIASES: Record<string, string> = {
  bangalore: "Bengaluru",
  blr: "Bengaluru",
  bombay: "Mumbai",
  calcutta: "Kolkata",
  madras: "Chennai",
  gurgaon: "Gurugram",
  delhi: "New Delhi",
  ncr: "New Delhi",
  trivandrum: "Thiruvananthapuram",
  cochin: "Kochi",
  mysore: "Mysuru",
  poona: "Pune",
  orissa: "Odisha",
  banaras: "Varanasi",
  benaras: "Varanasi",
};

const MAX_TOOL_ROUNDS = 4;
const MAX_RESULTS_RETURNED = 6;

export interface ChatMessageInput {
  role: "user" | "assistant";
  content: string;
}

export interface ChatContextInput {
  pathname?: string;
  propertyId?: number;
}

export interface AuthenticatedUser {
  id: string;
  role: string;
}

export interface PropertyCardDTO {
  id: number;
  name: string;
  city: string;
  state: string;
  pricePerMonth: number;
  beds: number;
  baths: number;
  squareFeet: number;
  photoUrl: string;
  propertyType: string;
}

export interface AiChatResponse {
  reply: string;
  properties?: PropertyCardDTO[];
  searchUrl?: string;
  fallback?: boolean;
}

interface SearchPropertiesArgs {
  location?: string;
  propertyType?: string;
  beds?: number;
  baths?: number;
  minPrice?: number;
  maxPrice?: number;
  amenities?: string[];
}

interface RawSearchRow {
  id: number;
  name: string;
  pricePerMonth: number;
  securityDeposit: number;
  beds: number;
  baths: number;
  squareFeet: number;
  propertyType: string;
  amenities: string[];
  isPetsAllowed: boolean;
  isParkingIncluded: boolean;
  photoUrls: string[];
  city: string;
  state: string;
  country: string;
  longitude: number | null;
  latitude: number | null;
}

const normalizeLocationTerm = (raw?: string): string | undefined => {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const alias = CITY_ALIASES[trimmed.toLowerCase()];
  return alias || trimmed;
};

const formatINR = (amount: number): string =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);

function buildSearchUrl(
  args: SearchPropertiesArgs,
  rows: RawSearchRow[],
): string {
  const params = new URLSearchParams();
  const normalizedLocation = normalizeLocationTerm(args.location);
  const distinctCities = [...new Set(rows.map((r) => r.city).filter(Boolean))];
  const distinctStates = [...new Set(rows.map((r) => r.state).filter(Boolean))];

  const coordsRows = rows.filter(
    (r) =>
      typeof r.longitude === "number" &&
      Number.isFinite(r.longitude) &&
      typeof r.latitude === "number" &&
      Number.isFinite(r.latitude),
  );

  if (normalizedLocation?.toLowerCase() === "india") {
    params.set("location", "India");
    params.set("placeType", "country");
  } else if (distinctCities.length === 1 && coordsRows.length > 0) {
    // Single city matched: pass real average lng,lat so Mapbox flies straight there
    const avgLng =
      coordsRows.reduce((sum, r) => sum + (r.longitude as number), 0) /
      coordsRows.length;
    const avgLat =
      coordsRows.reduce((sum, r) => sum + (r.latitude as number), 0) /
      coordsRows.length;
    params.set("location", distinctCities[0]);
    params.set("coordinates", `${avgLng.toFixed(5)},${avgLat.toFixed(5)}`);
  } else if (distinctStates.length === 1) {
    params.set("location", distinctStates[0]);
    params.set("placeType", "region");
  } else {
    params.set("location", "India");
    params.set("placeType", "country");
  }

  if (typeof args.minPrice === "number" || typeof args.maxPrice === "number") {
    const min = typeof args.minPrice === "number" ? String(args.minPrice) : "";
    const max = typeof args.maxPrice === "number" ? String(args.maxPrice) : "";
    params.set("priceRange", `${min},${max}`);
  }

  if (typeof args.beds === "number" && args.beds > 0) {
    params.set("beds", String(args.beds));
  }

  if (typeof args.baths === "number" && args.baths > 0) {
    params.set("baths", String(args.baths));
  }

  if (
    args.propertyType &&
    VALID_PROPERTY_TYPES.includes(
      args.propertyType as (typeof VALID_PROPERTY_TYPES)[number],
    )
  ) {
    params.set("propertyType", args.propertyType);
  }

  const validAmenities = (args.amenities || []).filter((a) =>
    VALID_AMENITIES.includes(a as (typeof VALID_AMENITIES)[number]),
  );
  if (validAmenities.length > 0) {
    params.set("amenities", validAmenities.join(","));
  }

  return `/search?${params.toString()}`;
}

async function searchPropertiesTool(args: SearchPropertiesArgs): Promise<{
  llmResult: Record<string, unknown>;
  cards: PropertyCardDTO[];
  searchUrl: string;
}> {
  const whereConditions: Prisma.Sql[] = [];
  const normalizedLocation = normalizeLocationTerm(args.location);

  if (normalizedLocation) {
    const pattern = `%${normalizedLocation}%`;
    whereConditions.push(
      Prisma.sql`(
        l.city ILIKE ${pattern}
        OR l.state ILIKE ${pattern}
        OR l.country ILIKE ${pattern}
        OR l.address ILIKE ${pattern}
      )`,
    );
  }

  if (
    args.propertyType &&
    VALID_PROPERTY_TYPES.includes(
      args.propertyType as (typeof VALID_PROPERTY_TYPES)[number],
    )
  ) {
    whereConditions.push(
      Prisma.sql`p."propertyType" = ${args.propertyType}::"PropertyType"`,
    );
  }

  if (
    typeof args.beds === "number" &&
    Number.isFinite(args.beds) &&
    args.beds >= 0
  ) {
    whereConditions.push(Prisma.sql`p.beds >= ${Math.floor(args.beds)}`);
  }

  if (
    typeof args.baths === "number" &&
    Number.isFinite(args.baths) &&
    args.baths >= 0
  ) {
    whereConditions.push(Prisma.sql`p.baths >= ${args.baths}`);
  }

  if (
    typeof args.minPrice === "number" &&
    Number.isFinite(args.minPrice) &&
    args.minPrice >= 0
  ) {
    whereConditions.push(Prisma.sql`p."pricePerMonth" >= ${args.minPrice}`);
  }

  if (
    typeof args.maxPrice === "number" &&
    Number.isFinite(args.maxPrice) &&
    args.maxPrice > 0
  ) {
    whereConditions.push(Prisma.sql`p."pricePerMonth" <= ${args.maxPrice}`);
  }

  const validAmenities = (args.amenities || []).filter((a) =>
    VALID_AMENITIES.includes(a as (typeof VALID_AMENITIES)[number]),
  );
  if (validAmenities.length > 0) {
    whereConditions.push(
      Prisma.sql`p.amenities @> ${validAmenities}::"Amenity"[]`,
    );
  }

  const query = Prisma.sql`
    SELECT
      p.id,
      p.name,
      p."pricePerMonth",
      p."securityDeposit",
      p.beds,
      p.baths,
      p."squareFeet",
      p."propertyType"::text AS "propertyType",
      p.amenities::text[] AS amenities,
      p."isPetsAllowed",
      p."isParkingIncluded",
      p."photoUrls",
      l.city,
      l.state,
      l.country,
      ST_X(l.coordinates::geometry) AS longitude,
      ST_Y(l.coordinates::geometry) AS latitude
    FROM "Property" p
    JOIN "Location" l ON p."locationId" = l.id
    ${
      whereConditions.length > 0
        ? Prisma.sql`WHERE ${Prisma.join(whereConditions, " AND ")}`
        : Prisma.empty
    }
    ORDER BY p."pricePerMonth" ASC, p.id ASC
    LIMIT ${MAX_RESULTS_RETURNED}
  `;

  const rows = await prisma.$queryRaw<RawSearchRow[]>(query);
  const searchUrl = buildSearchUrl(args, rows);

  // Sanitized UI cards (safe public fields only)
  const cards: PropertyCardDTO[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    city: row.city,
    state: row.state,
    pricePerMonth: row.pricePerMonth,
    beds: row.beds,
    baths: row.baths,
    squareFeet: row.squareFeet,
    photoUrl: row.photoUrls?.[0] || "/placeholder.jpg",
    propertyType: row.propertyType,
  }));

  // Sanitized summary sent to Gemini (NO manager/tenant emails or phones!)
  const llmResult = {
    count: rows.length,
    searchUrl,
    currency: "INR",
    listings: rows.map((row) => ({
      id: row.id,
      name: row.name,
      city: row.city,
      state: row.state,
      propertyType: row.propertyType,
      pricePerMonthINR: row.pricePerMonth,
      securityDepositINR: row.securityDeposit,
      beds: row.beds,
      baths: row.baths,
      squareFeet: row.squareFeet,
      isPetsAllowed: row.isPetsAllowed,
      isParkingIncluded: row.isParkingIncluded,
      amenities: row.amenities,
    })),
  };

  return { llmResult, cards, searchUrl };
}

async function getPropertyDetailsTool(
  propertyId: number,
): Promise<Record<string, unknown>> {
  if (!Number.isInteger(propertyId) || propertyId <= 0) {
    return { error: "Invalid propertyId. Must be a positive integer." };
  }

  const property = await prisma.property.findUnique({
    where: { id: propertyId },
    select: {
      id: true,
      name: true,
      description: true,
      pricePerMonth: true,
      securityDeposit: true,
      beds: true,
      baths: true,
      squareFeet: true,
      propertyType: true,
      amenities: true,
      highlights: true,
      isPetsAllowed: true,
      isParkingIncluded: true,
      averageRating: true,
      numberOfReviews: true,
      location: {
        select: {
          address: true,
          city: true,
          state: true,
          country: true,
          postalCode: true,
        },
      },
    },
  });

  if (!property) {
    return { error: `Property with ID ${propertyId} was not found.` };
  }

  const moveInTotal = property.pricePerMonth + property.securityDeposit;

  return {
    id: property.id,
    name: property.name,
    description: property.description,
    propertyType: property.propertyType,
    currency: "INR",
    pricePerMonthINR: property.pricePerMonth,
    pricePerMonthFormatted: formatINR(property.pricePerMonth),
    securityDepositINR: property.securityDeposit,
    securityDepositFormatted: formatINR(property.securityDeposit),
    moveInTotalINR: moveInTotal,
    moveInTotalFormatted: formatINR(moveInTotal),
    leaseTenureNote:
      "Standard Rentora Indian residential leases are 11 months. There is no separate application fee.",
    beds: property.beds,
    baths: property.baths,
    squareFeet: property.squareFeet,
    isPetsAllowed: property.isPetsAllowed,
    isParkingIncluded: property.isParkingIncluded,
    amenities: property.amenities,
    highlights: property.highlights,
    averageRating: property.averageRating,
    numberOfReviews: property.numberOfReviews,
    location: property.location,
  };
}

async function getMyRentalsSummaryTool(
  user: AuthenticatedUser | undefined,
): Promise<Record<string, unknown>> {
  if (!user) {
    return {
      error:
        "Authentication required. Please sign in to view your Rentora account summary.",
    };
  }

  if (user.role === "manager") {
    const [propertyCount, pendingApplicationsCount, activeLeasesCount] =
      await Promise.all([
        prisma.property.count({
          where: { managerCognitoId: user.id },
        }),
        prisma.application.count({
          where: {
            status: "Pending",
            property: { managerCognitoId: user.id },
          },
        }),
        prisma.lease.count({
          where: {
            property: { managerCognitoId: user.id },
            endDate: { gte: new Date() },
          },
        }),
      ]);

    const pendingApplications = await prisma.application.findMany({
      where: {
        status: "Pending",
        property: { managerCognitoId: user.id },
      },
      orderBy: { applicationDate: "desc" },
      take: 5,
      select: {
        id: true,
        status: true,
        applicationDate: true,
        property: {
          select: {
            id: true,
            name: true,
            location: { select: { city: true } },
          },
        },
      },
    });

    return {
      role: "manager",
      totalProperties: propertyCount,
      pendingApplicationsCount,
      activeLeasesCount,
      recentPendingApplications: pendingApplications.map((app) => ({
        applicationId: app.id,
        propertyId: app.property.id,
        propertyName: app.property.name,
        city: app.property.location.city,
        status: app.status,
        submittedOn: app.applicationDate.toISOString().split("T")[0],
      })),
    };
  }

  // Default: tenant role — strictly scoped to user.id
  const [applications, leases] = await Promise.all([
    prisma.application.findMany({
      where: { tenantCognitoId: user.id },
      orderBy: { applicationDate: "desc" },
      take: 10,
      select: {
        id: true,
        status: true,
        applicationDate: true,
        property: {
          select: {
            id: true,
            name: true,
            location: { select: { city: true, state: true } },
          },
        },
      },
    }),
    prisma.lease.findMany({
      where: { tenantCognitoId: user.id },
      orderBy: { startDate: "desc" },
      take: 5,
      select: {
        id: true,
        startDate: true,
        endDate: true,
        rent: true,
        deposit: true,
        property: {
          select: {
            id: true,
            name: true,
            location: { select: { city: true } },
          },
        },
        payments: {
          orderBy: [{ dueDate: "asc" }, { id: "asc" }],
          select: {
            id: true,
            amountDue: true,
            amountPaid: true,
            dueDate: true,
            paymentDate: true,
            paymentStatus: true,
            paymentMethod: true,
            description: true,
          },
        },
      },
    }),
  ]);

  const TOTAL_LEASE_MONTHS = 11;
  const calculateCycleDueDate = (startDate: Date, cycleIndex: number): Date => {
    const dueDate = new Date(startDate);
    dueDate.setMonth(dueDate.getMonth() + cycleIndex);
    return dueDate;
  };
  const formatDateISO = (d: Date): string => d.toISOString().split("T")[0];

  const pendingPayments = leases.flatMap((lease) =>
    lease.payments
      .filter(
        (p) =>
          (p.paymentStatus === "Pending" ||
            p.paymentStatus === "Overdue" ||
            p.paymentStatus === "PartiallyPaid") &&
          p.amountDue - p.amountPaid > 0,
      )
      .map((p) => {
        const remaining = Number(
          Math.max(0, p.amountDue - p.amountPaid).toFixed(2),
        );
        return {
          leaseId: lease.id,
          propertyName: lease.property.name,
          description: p.description || "Rent Payment",
          status: p.paymentStatus,
          dueDate: formatDateISO(p.dueDate),
          amountRemainingINR: remaining,
          amountRemainingFormatted: formatINR(remaining),
        };
      }),
  );

  const totalPendingINR = pendingPayments.reduce(
    (sum, p) => sum + p.amountRemainingINR,
    0,
  );

  const activeLeases = leases.map((lease) => {
    const paidPayments = lease.payments.filter(
      (p) => p.paymentStatus === "Paid",
    );
    const paidCount = paidPayments.length;
    const unpaidPayment = lease.payments.find(
      (p) =>
        (p.paymentStatus === "Pending" ||
          p.paymentStatus === "Overdue" ||
          p.paymentStatus === "PartiallyPaid") &&
        p.amountDue - p.amountPaid > 0,
    );

    const lastPaid = paidPayments
      .slice()
      .sort(
        (a, b) =>
          b.paymentDate.getTime() - a.paymentDate.getTime() || b.id - a.id,
      )[0];

    let nextUpcomingPayment: Record<string, unknown> | null = null;
    if (unpaidPayment) {
      const remaining = Number(
        Math.max(0, unpaidPayment.amountDue - unpaidPayment.amountPaid).toFixed(
          2,
        ),
      );
      nextUpcomingPayment = {
        cycleNumber: paidCount + 1,
        description: unpaidPayment.description || "Pending Rent Payment",
        status: unpaidPayment.paymentStatus,
        dueDate: formatDateISO(unpaidPayment.dueDate),
        amountINR: remaining,
        amountFormatted: formatINR(remaining),
        isBilled: true,
      };
    } else if (paidCount < TOTAL_LEASE_MONTHS) {
      const cycleNumber = paidCount + 1;
      const dueDate = calculateCycleDueDate(lease.startDate, paidCount);
      nextUpcomingPayment = {
        cycleNumber,
        description: `Monthly Rent - Month ${cycleNumber}`,
        status: "Upcoming",
        dueDate: formatDateISO(dueDate),
        amountINR: lease.rent,
        amountFormatted: formatINR(lease.rent),
        isBilled: false,
      };
    }

    return {
      leaseId: lease.id,
      propertyId: lease.property.id,
      propertyName: lease.property.name,
      city: lease.property.location.city,
      startDate: formatDateISO(lease.startDate),
      endDate: formatDateISO(lease.endDate),
      monthlyRentINR: lease.rent,
      securityDepositINR: lease.deposit,
      totalLeaseMonths: TOTAL_LEASE_MONTHS,
      paidMonthsCount: paidCount,
      remainingMonthsCount: Math.max(0, TOTAL_LEASE_MONTHS - paidCount),
      isFullyPaid: paidCount >= TOTAL_LEASE_MONTHS && !unpaidPayment,
      lastPaidPayment: lastPaid
        ? {
            description: lastPaid.description || "Rent Payment",
            amountPaidINR: lastPaid.amountPaid,
            amountPaidFormatted: formatINR(lastPaid.amountPaid),
            paidOn: formatDateISO(lastPaid.paymentDate),
            paymentMethod: lastPaid.paymentMethod || "Razorpay",
          }
        : null,
      paidPayments: paidPayments.map((p) => ({
        description: p.description || "Rent Payment",
        dueDate: formatDateISO(p.dueDate),
        paidOn: formatDateISO(p.paymentDate),
        amountPaidINR: p.amountPaid,
        amountPaidFormatted: formatINR(p.amountPaid),
        paymentMethod: p.paymentMethod || "Razorpay",
      })),
      nextUpcomingPayment,
    };
  });

  return {
    role: "tenant",
    applicationsCount: applications.length,
    applications: applications.map((app) => ({
      applicationId: app.id,
      propertyId: app.property.id,
      propertyName: app.property.name,
      city: app.property.location.city,
      status: app.status,
      submittedOn: formatDateISO(app.applicationDate),
    })),
    activeLeases,
    totalPendingDuesINR: totalPendingINR,
    totalPendingDuesFormatted: formatINR(totalPendingINR),
    pendingPayments,
  };
}

const searchPropertiesDeclaration: FunctionDeclaration = {
  name: "search_properties",
  description:
    "Search real Indian rental properties available on Rentora by location (city, state, or India), property type, bedrooms, bathrooms, monthly rent budget in INR, and amenities.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      location: {
        type: Type.STRING,
        description:
          "City, state, or neighborhood in India (e.g. Bengaluru, Mumbai, New Delhi, Goa, Maharashtra, Odisha).",
      },
      propertyType: {
        type: Type.STRING,
        enum: [...VALID_PROPERTY_TYPES],
        description: "Exact Rentora property type enum.",
      },
      beds: {
        type: Type.NUMBER,
        description: "Minimum number of bedrooms (e.g. 2 for 2BHK).",
      },
      baths: {
        type: Type.NUMBER,
        description: "Minimum number of bathrooms.",
      },
      minPrice: {
        type: Type.NUMBER,
        description: "Minimum monthly rent in INR (₹).",
      },
      maxPrice: {
        type: Type.NUMBER,
        description: "Maximum monthly rent in INR (₹).",
      },
      amenities: {
        type: Type.ARRAY,
        items: {
          type: Type.STRING,
          enum: [...VALID_AMENITIES],
        },
        description: "Required amenities from Rentora's Amenity enum.",
      },
    },
  },
};

const getPropertyDetailsDeclaration: FunctionDeclaration = {
  name: "get_property_details",
  description:
    "Get safe public details for a specific Rentora listing by propertyId, including monthly rent, security deposit, move-in total (rent + deposit), pets/parking rules, amenities, highlights, and location.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      propertyId: {
        type: Type.NUMBER,
        description: "Numeric ID of the property listing.",
      },
    },
    required: ["propertyId"],
  },
};

const getMyRentalsSummaryDeclaration: FunctionDeclaration = {
  name: "get_my_rentals_summary",
  description:
    "Fetch the currently signed-in user's own Rentora account summary. For tenants: applications, active 11-month leases, paid months count, paid payment history, last payment, pending INR dues, and exact next upcoming payment date and amount. For managers: property count and pending applications count.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

function buildSystemInstruction(
  user: AuthenticatedUser | undefined,
  context: ChatContextInput | undefined,
): string {
  const userLine = user
    ? `The user is signed in with role "${user.role || "tenant"}". You MUST call get_my_rentals_summary whenever they ask about their applications, leases, paid months, past payments, pending dues, or next payment date/amount.`
    : `The user is a guest (NOT signed in). If they ask about personal applications, leases, rent dues, or managed properties, politely tell them to sign in first.`;

  const contextLines: string[] = [];
  if (context?.pathname) {
    contextLines.push(`Current page path: ${context.pathname}`);
  }
  if (
    typeof context?.propertyId === "number" &&
    Number.isInteger(context.propertyId) &&
    context.propertyId > 0
  ) {
    contextLines.push(
      `The user is currently viewing property ID ${context.propertyId}. If they say "this property", "move-in cost", "deposit", "pets", or "parking", call get_property_details with propertyId=${context.propertyId}.`,
    );
  }

  return [
    "You are Rentora AI, the helpful rental assistant for Rentora (an Indian residential rental platform).",
    "RULES & GUARDRAILS:",
    "1. STRICT SCOPE: Only answer questions about Rentora, renting homes in India (prices in ₹ INR, 11-month standard leases, move-in cost = 1st month rent + security deposit, Razorpay rent payments, PDF agreements/receipts), searching properties on Rentora, or the signed-in user's own Rentora account.",
    "2. If a user asks about unrelated topics (coding homework, politics, math puzzles, medical/legal advice outside basic Rentora rental info, jokes, etc.), politely refuse and redirect them to Rentora rentals.",
    "3. NEVER invent or hallucinate listings, prices, lease dates, or dues. ALWAYS call the provided database tools to get real data. If search_properties returns 0 matches, do NOT drop the user's requested city or loop repeatedly — simply say no exact matches were found in that city/budget and suggest adjusting the budget or browsing Map Search.",
    "4. Always format money in Indian Rupees (₹) using Indian comma grouping (e.g., ₹25,000, ₹1,20,000).",
    "5. When you show search results, keep responses concise and friendly — the UI will automatically display clickable property cards and an 'Open in Map Search' button below your reply.",
    "6. Never ask for or reveal private emails, phone numbers, passwords, or API keys.",
    "7. NEVER do your own date or billing math for leases or rent payments. Always call the tool first and report the exact paid months count, last payment, and next upcoming payment date, cycle, and ₹ amount returned by the tool.",
    userLine,
    ...contextLines,
  ].join("\n");
}

function buildGeminiContents(messages: ChatMessageInput[]): Content[] {
  // Gemini requires the first content item to have role "user".
  // Strip any leading UI welcome/assistant messages.
  const firstUserIndex = messages.findIndex((m) => m.role === "user");
  const trimmed = firstUserIndex >= 0 ? messages.slice(firstUserIndex) : [];

  return trimmed.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
}

export async function runAiAgent(params: {
  messages: ChatMessageInput[];
  context?: ChatContextInput;
  user?: AuthenticatedUser;
}): Promise<AiChatResponse> {
  const { messages, context, user } = params;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  if (!apiKey) {
    return {
      reply:
        "Rentora AI is temporarily unavailable right now because the Gemini API key is not configured. You can still browse all Indian rentals directly using Map Search.",
      searchUrl: "/search?location=India&placeType=country",
      fallback: true,
    };
  }

  // Only expose get_my_rentals_summary to authenticated users
  const declarations: FunctionDeclaration[] = [
    searchPropertiesDeclaration,
    getPropertyDetailsDeclaration,
  ];
  if (user) {
    declarations.push(getMyRentalsSummaryDeclaration);
  }

  const ai = new GoogleGenAI({ apiKey });
  const contents: Content[] = buildGeminiContents(messages);

  if (contents.length === 0) {
    return {
      reply:
        "Hi! Ask me to find rental homes in India, check move-in costs for a listing, or summarize your Rentora applications and leases.",
    };
  }

  let collectedProperties: PropertyCardDTO[] | undefined;
  let collectedSearchUrl: string | undefined;

  try {
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const response = await ai.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction: buildSystemInstruction(user, context),
          tools: [{ functionDeclarations: declarations }],
          temperature: 0.3,
        },
      });

      const functionCalls = response.functionCalls;

      // If Gemini didn't ask for any tool, we have our final answer!
      if (!functionCalls || functionCalls.length === 0) {
        const replyText =
          response.text?.trim() ||
          "I couldn't generate a response for that. Try asking about Indian rental listings on Rentora!";
        return {
          reply: replyText,
          properties: collectedProperties,
          searchUrl: collectedSearchUrl,
        };
      }

      // Append Gemini's model turn verbatim (preserves thought signatures in Gemini 2.5)
      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      }

      // Execute every requested tool call and send results back as a user turn
      const functionResponseParts: Part[] = [];

      for (const call of functionCalls) {
        const name = call.name || "";
        const args = (call.args || {}) as Record<string, unknown>;
        let toolOutput: Record<string, unknown>;

        if (name === "search_properties") {
          const searchResult = await searchPropertiesTool(
            args as SearchPropertiesArgs,
          );
          toolOutput = searchResult.llmResult;
          if (searchResult.cards.length > 0) {
            collectedProperties = searchResult.cards;
          }
          collectedSearchUrl = searchResult.searchUrl;
        } else if (name === "get_property_details") {
          const targetId = Number(args.propertyId);
          toolOutput = await getPropertyDetailsTool(targetId);
        } else if (name === "get_my_rentals_summary") {
          toolOutput = await getMyRentalsSummaryTool(user);
        } else {
          toolOutput = { error: `Unknown tool: ${name}` };
        }

        functionResponseParts.push({
          functionResponse: {
            name,
            id: call.id,
            response: { result: toolOutput },
          },
        });
      }

      contents.push({
        role: "user",
        parts: functionResponseParts,
      });
    }

    return {
      reply:
        "I ran into too many steps trying to look that up. Please try asking a more specific question about a city, budget, or property!",
      properties: collectedProperties,
      searchUrl: collectedSearchUrl,
    };
  } catch (error) {
    console.error("Gemini AI agent error:", error);
    return {
      reply:
        "I'm having trouble connecting to the AI service right now. Please try again in a moment, or explore listings directly in Map Search.",
      searchUrl: "/search?location=India&placeType=country",
      fallback: true,
    };
  }
}
