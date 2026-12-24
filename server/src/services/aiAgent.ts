import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
} from "@google/genai";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  detectPromptInjection,
  escapeSqlLike,
  redactMessagesForGemini,
  sanitizeAiOutput,
} from "./aiGuardrails";
import { searchKnowledgeBase } from "./knowledgeBase";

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

export interface KnowledgeSourceDTO {
  id: string;
  title: string;
}

export interface AiChatResponse {
  reply: string;
  properties?: PropertyCardDTO[];
  searchUrl?: string;
  sources?: KnowledgeSourceDTO[];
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

let cachedLocations: { values: string[]; expiresAt: number } | null = null;
const LOCATION_CACHE_TTL_MS = 10 * 60 * 1000;

async function getKnownLocations(): Promise<string[]> {
  if (cachedLocations && Date.now() < cachedLocations.expiresAt) {
    return cachedLocations.values;
  }

  try {
    const locations = await prisma.location.findMany({
      select: { city: true, state: true },
      distinct: ["city", "state"],
    });
    const set = new Set<string>(Object.keys(CITY_ALIASES));
    for (const loc of locations) {
      if (loc.city?.trim()) set.add(loc.city.trim());
      if (loc.state?.trim()) set.add(loc.state.trim());
    }
    // Match longest names first (e.g. "New Delhi" before "Delhi")
    const values = [...set].sort((a, b) => b.length - a.length);
    cachedLocations = { values, expiresAt: Date.now() + LOCATION_CACHE_TTL_MS };
    return values;
  } catch {
    return Object.keys(CITY_ALIASES).sort((a, b) => b.length - a.length);
  }
}

const escapeRegex = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Safety net for lightweight models that sometimes drop filters (like city or BHK)
 * during multi-turn conversations. Only fills in fields Gemini left empty/missing
 * (or mistakenly defaulted location to "India") when the latest user message states them explicitly.
 */
async function mergeMissingSearchArgsFromMessage(
  rawArgs: SearchPropertiesArgs,
  latestUserMessage?: string,
): Promise<SearchPropertiesArgs> {
  if (!latestUserMessage) return rawArgs;
  const merged: SearchPropertiesArgs = { ...rawArgs };
  const msg = latestUserMessage;

  // 1. Recover explicit city/state if Gemini omitted location or broadened it to "India"
  const rawLoc =
    typeof merged.location === "string" ? merged.location.trim() : "";
  const isMissingOrCountry = !rawLoc || rawLoc.toLowerCase() === "india";
  if (isMissingOrCountry) {
    const knownLocations = await getKnownLocations();
    for (const loc of knownLocations) {
      const regex = new RegExp(`\\b${escapeRegex(loc)}\\b`, "i");
      if (regex.test(msg)) {
        merged.location = CITY_ALIASES[loc.toLowerCase()] || loc;
        break;
      }
    }
  }

  // 2. Recover explicit BHK / bedroom count (e.g. "2 BHK", "2BHK", "3 bedrooms")
  if (typeof merged.beds !== "number" || !Number.isFinite(merged.beds)) {
    const bedsMatch = msg.match(/\b([1-9])\s*(?:bhk|bed(?:room)?s?)\b/i);
    if (bedsMatch) {
      merged.beds = Number(bedsMatch[1]);
    }
  }

  // 3. Recover explicit property type if omitted
  if (!merged.propertyType) {
    const lower = msg.toLowerCase();
    if (/\bapartments?\b|\bflats?\b/.test(lower)) {
      merged.propertyType = "Apartment";
    } else if (/\bvillas?\b/.test(lower)) {
      merged.propertyType = "Villa";
    } else if (/\btownhouses?\b/.test(lower)) {
      merged.propertyType = "Townhouse";
    } else if (/\bcottages?\b/.test(lower)) {
      merged.propertyType = "Cottage";
    } else if (/\btiny\s*houses?\b/.test(lower)) {
      merged.propertyType = "Tinyhouse";
    } else if (/\brooms?\b/.test(lower)) {
      merged.propertyType = "Rooms";
    }
  }

  // 4. Recover explicit max price (e.g. "under 50000", "under ₹50,000", "below 50k")
  if (typeof merged.maxPrice !== "number" || !Number.isFinite(merged.maxPrice)) {
    const priceMatch = msg.match(
      /\b(?:under|below|max|upto|up\s+to|within|less\s+than)\s*(?:₹|rs\.?|inr)?\s*([\d,]+)\s*(k)?\b/i,
    );
    if (priceMatch) {
      const numeric = Number(priceMatch[1].replace(/,/g, ""));
      if (Number.isFinite(numeric) && numeric > 0) {
        merged.maxPrice = priceMatch[2] ? numeric * 1000 : numeric;
      }
    }
  }

  return merged;
}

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
    const pattern = `%${escapeSqlLike(normalizedLocation)}%`;
    whereConditions.push(
      Prisma.sql`(
        l.city ILIKE ${pattern} ESCAPE '\\'
        OR l.state ILIKE ${pattern} ESCAPE '\\'
        OR l.country ILIKE ${pattern} ESCAPE '\\'
        OR l.address ILIKE ${pattern} ESCAPE '\\'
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
    const TOTAL_LEASE_MONTHS = 11;
    const formatDateISO = (d: Date): string => d.toISOString().split("T")[0];
    const now = new Date();

    const [
      properties,
      pendingApplicationsCount,
      approvedApplicationsCount,
      activeLeasesCount,
      pendingApplications,
      approvedApplications,
      activeLeases,
    ] = await Promise.all([
      prisma.property.findMany({
        where: { managerCognitoId: user.id },
        orderBy: { id: "desc" },
        take: 20,
        select: {
          id: true,
          name: true,
          propertyType: true,
          pricePerMonth: true,
          securityDeposit: true,
          beds: true,
          baths: true,
          location: { select: { city: true, state: true } },
          _count: {
            select: {
              applications: { where: { status: "Pending" } },
              leases: { where: { endDate: { gte: now } } },
            },
          },
        },
      }),
      prisma.application.count({
        where: {
          status: "Pending",
          property: { managerCognitoId: user.id },
        },
      }),
      prisma.application.count({
        where: {
          status: "Approved",
          property: { managerCognitoId: user.id },
        },
      }),
      prisma.lease.count({
        where: {
          property: { managerCognitoId: user.id },
          endDate: { gte: now },
        },
      }),
      prisma.application.findMany({
        where: {
          status: "Pending",
          property: { managerCognitoId: user.id },
        },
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
              location: { select: { city: true } },
            },
          },
        },
      }),
      prisma.application.findMany({
        where: {
          status: "Approved",
          property: { managerCognitoId: user.id },
        },
        orderBy: { applicationDate: "desc" },
        take: 10,
        select: {
          id: true,
          status: true,
          applicationDate: true,
          leaseId: true,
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
        where: {
          property: { managerCognitoId: user.id },
          endDate: { gte: now },
        },
        orderBy: { startDate: "desc" },
        take: 10,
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
              location: { select: { city: true, state: true } },
            },
          },
          payments: {
            select: { paymentStatus: true },
          },
        },
      }),
    ]);

    return {
      role: "manager",
      totalProperties: properties.length,
      pendingApplicationsCount,
      approvedApplicationsCount,
      activeLeasesCount,
      managedProperties: properties.map((p) => ({
        propertyId: p.id,
        propertyName: p.name,
        city: p.location.city,
        state: p.location.state,
        propertyType: p.propertyType,
        pricePerMonthINR: p.pricePerMonth,
        pricePerMonthFormatted: formatINR(p.pricePerMonth),
        securityDepositINR: p.securityDeposit,
        securityDepositFormatted: formatINR(p.securityDeposit),
        beds: p.beds,
        baths: p.baths,
        pendingApplicationsCount: p._count.applications,
        activeLeasesCount: p._count.leases,
      })),
      recentPendingApplications: pendingApplications.map((app) => ({
        applicationId: app.id,
        propertyId: app.property.id,
        propertyName: app.property.name,
        city: app.property.location.city,
        status: app.status,
        submittedOn: formatDateISO(app.applicationDate),
      })),
      approvedApplications: approvedApplications.map((app) => ({
        applicationId: app.id,
        leaseId: app.leaseId,
        propertyId: app.property.id,
        propertyName: app.property.name,
        city: app.property.location.city,
        state: app.property.location.state,
        status: app.status,
        submittedOn: formatDateISO(app.applicationDate),
      })),
      activeLeases: activeLeases.map((lease) => {
        const paidCount = lease.payments.filter(
          (p) => p.paymentStatus === "Paid",
        ).length;
        return {
          leaseId: lease.id,
          propertyId: lease.property.id,
          propertyName: lease.property.name,
          city: lease.property.location.city,
          state: lease.property.location.state,
          startDate: formatDateISO(lease.startDate),
          endDate: formatDateISO(lease.endDate),
          monthlyRentINR: lease.rent,
          monthlyRentFormatted: formatINR(lease.rent),
          securityDepositINR: lease.deposit,
          securityDepositFormatted: formatINR(lease.deposit),
          totalLeaseMonths: TOTAL_LEASE_MONTHS,
          paidMonthsCount: paidCount,
          remainingMonthsCount: Math.max(0, TOTAL_LEASE_MONTHS - paidCount),
        };
      }),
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
    "Fetch the currently signed-in user's own Rentora account summary. For tenants: applications, active 11-month leases, paid months count, paid payment history, last payment, pending INR dues, and exact next upcoming payment date and amount. For managers: listed property names & details, pending applications, approved applications (with property names and lease IDs), and active 11-month leases (with property names, dates, rent, deposit, and paid months count).",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const searchKnowledgeBaseDeclaration: FunctionDeclaration = {
  name: "search_knowledge_base",
  description:
    "Search Rentora's official policy knowledge base for rules and how-to guides: 11-month Indian residential leases, agreement PDFs, move-in cost (rent + deposit, no application fee), refundable security deposit policy, Razorpay payments/receipts, tenant application/approval/reapply rules, 50 km city vs state/India map search, and manager listing guides. Call this FIRST whenever the user asks how, why, policy, rules, deposit refund, lease duration, how to pay, or how to apply.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description:
          "Short search query describing the Rentora policy or how-to topic (e.g. 'security deposit refund', '11 month lease why', 'how to apply duplicate').",
      },
      limit: {
        type: Type.NUMBER,
        description:
          "Maximum number of articles to return (1 to 3, default 3).",
      },
    },
    required: ["query"],
  },
};

function buildSystemInstruction(
  user: AuthenticatedUser | undefined,
  context: ChatContextInput | undefined,
): string {
  const isManager = user?.role?.toLowerCase() === "manager";

  const userLine = !user
    ? `The user is currently a GUEST (NOT signed in). ALWAYS trust this current status over any earlier message in the chat history. Guests can search public listings, use Map Search, and read Rentora policies, but CANNOT view tenant or manager personal account data — if they ask about personal applications, leases, rent dues, or managed properties, politely tell them to sign in first.`
    : isManager
      ? `The user is currently signed in with role "manager". ALWAYS trust this current sign-in status and role over any earlier assistant message that said the user was a guest or not signed in. In Rentora, managers CANNOT search/browse public listings or open Map Search (/search and / redirect managers to /managers/properties), and CANNOT apply for homes, save favorites, or pay rent. Managers ONLY manage their own properties (/managers/properties), add new listings (/managers/newproperty), approve/deny applications (/managers/applications), view tenants/leases & download agreement PDFs (/managers/properties/[id]), and update settings (/managers/settings). When linking to manager pages, ALWAYS use those exact paths (e.g. [View Properties](/managers/properties), [Add New Property](/managers/newproperty), [Review Applications](/managers/applications), [Manager Settings](/managers/settings)) — never link to "/". You MUST call get_my_rentals_summary whenever they ask about their own properties, applications, or leases.`
      : `The user is currently signed in with role "tenant". ALWAYS trust this current sign-in status and role over any earlier assistant message that said the user was a guest or not signed in. You MUST call get_my_rentals_summary whenever they ask about their own applications, leases, paid months, past payments, pending dues, or next payment date/amount.`;

  const contextLines: string[] = [];
  if (context?.pathname) {
    contextLines.push(`Current page path: ${context.pathname}`);
  }
  if (
    !isManager &&
    typeof context?.propertyId === "number" &&
    Number.isInteger(context.propertyId) &&
    context.propertyId > 0
  ) {
    contextLines.push(
      `The user is currently viewing property ID ${context.propertyId}. If they say "this property", "move-in cost", "deposit", "pets", or "parking", call get_property_details with propertyId=${context.propertyId}.`,
    );
  }

  const rule3 = isManager
    ? "3. NEVER invent or hallucinate properties, applications, lease dates, or dues. ALWAYS call get_my_rentals_summary or search_knowledge_base for real data. Managers cannot search public listings or browse Map Search."
    : "3. NEVER invent or hallucinate listings, prices, lease dates, or dues. ALWAYS call the provided database tools to get real data. When calling search_properties, ALWAYS pass EVERY filter mentioned in the user's latest message (location/city/state, beds/BHK, propertyType, minPrice, maxPrice, amenities) — NEVER omit location or beds on a follow-up turn. If search_properties returns 0 matches, do NOT drop the user's requested city or loop repeatedly — simply say no exact matches were found in that city/budget and suggest adjusting the budget or browsing Map Search.";

  const rule5 = isManager
    ? "5. NEVER tell a manager to 'Open in Map Search', 'browse Map Search', visit /search, or search public properties — even if a retrieved knowledge base article mentions Map Search. If a manager asks about 'map' or 'search', briefly explain that Map Search (50 km city radius / state / All India) is only for tenants and guests, and direct managers to their own dashboard pages (/managers/properties, /managers/newproperty, /managers/applications, /managers/settings)."
    : "5. When you show search results, keep responses concise and friendly — the UI will automatically display clickable property cards and an 'Open in Map Search' button below your reply.";

  return [
    "You are Rentora AI, the helpful rental assistant for Rentora (an Indian residential rental platform).",
    "RULES & GUARDRAILS:",
    "1. STRICT SCOPE: Only answer questions about Rentora, renting homes in India (prices in ₹ INR, 11-month standard leases, move-in cost = 1st month rent + security deposit, Razorpay rent payments, PDF agreements/receipts), searching properties on Rentora (for guests/tenants), or the signed-in user's own Rentora account.",
    "2. If a user asks about unrelated topics (coding homework, politics, math puzzles, medical/legal advice outside basic Rentora rental info, jokes, etc.), politely refuse and redirect them to Rentora.",
    rule3,
    "4. Always format money in Indian Rupees (₹) using Indian comma grouping (e.g., ₹25,000, ₹1,20,000).",
    rule5,
    "6. Never ask for or reveal private emails, phone numbers, passwords, or API keys.",
    "7. NEVER do your own date or billing math for leases or rent payments. Always call the tool first and report the exact paid months count, last payment, and next upcoming payment date, cycle, and ₹ amount returned by the tool.",
    "8. POLICY & HOW-TO QUESTIONS (RAG): Whenever the user asks 'how', 'why', 'policy', 'rules', 'deposit refund', 'lease duration', 'application fee', 'how to pay', 'how to apply', 'reapply', 'map radius', or 'manager guide', you MUST call search_knowledge_base FIRST and ground your answer strictly in the retrieved Rentora articles. Do not guess or invent policies that are not in the retrieved articles.",
    "9. PERSONAL ACCOUNT QUERIES: NEVER call search_properties to find a signed-in manager's or tenant's own listed, approved, pending, or leased properties. ONLY call get_my_rentals_summary (which already returns exact property names, approved/pending applications, and active leases) and answer directly from it.",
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
  const isManager = user?.role?.toLowerCase() === "manager";

  const latestUserMessage = [...messages]
    .reverse()
    .find((m) => m.role === "user")?.content;

  if (latestUserMessage) {
    const injectionCheck = detectPromptInjection(latestUserMessage);
    if (injectionCheck.blocked) {
      return {
        reply:
          injectionCheck.safeReply ||
          "I can only help with Rentora rentals, leases, payments, and platform policies.",
      };
    }
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  if (!apiKey) {
    return isManager
      ? {
          reply:
            "Rentora AI is temporarily unavailable right now because the Gemini API key is not configured. You can still manage your properties and applications directly from your Manager Dashboard (/managers/properties).",
          fallback: true,
        }
      : {
          reply:
            "Rentora AI is temporarily unavailable right now because the Gemini API key is not configured. You can still browse all Indian rentals directly using Map Search.",
          searchUrl: "/search?location=India&placeType=country",
          fallback: true,
        };
  }

  // Expose tools strictly according to user role:
  // - Managers: only KB policies + their own manager summary (cannot search public listings / Map Search)
  // - Guests/Tenants: public property search, property details, KB policies (+ personal summary when signed in)
  const declarations: FunctionDeclaration[] = isManager
    ? [searchKnowledgeBaseDeclaration, getMyRentalsSummaryDeclaration]
    : [
        searchPropertiesDeclaration,
        getPropertyDetailsDeclaration,
        searchKnowledgeBaseDeclaration,
        ...(user ? [getMyRentalsSummaryDeclaration] : []),
      ];

  const ai = new GoogleGenAI({ apiKey });
  // Redact emails, phones, PAN, Aadhaar, and card numbers before sending to Gemini
  const redactedMessages = redactMessagesForGemini(messages);
  const contents: Content[] = buildGeminiContents(redactedMessages);

  if (contents.length === 0) {
    return {
      reply: isManager
        ? "Hi! Ask me about your listed properties, pending or approved applications, active 11-month leases, or Rentora manager policies."
        : "Hi! Ask me to find rental homes in India, check move-in costs for a listing, or summarize your Rentora applications and leases.",
    };
  }

  let collectedProperties: PropertyCardDTO[] | undefined;
  let collectedSearchUrl: string | undefined;

  const collectedSourcesMap = new Map<string, KnowledgeSourceDTO>();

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
          (isManager
            ? "I couldn't generate a response for that. Try asking about your properties, applications, or active leases!"
            : "I couldn't generate a response for that. Try asking about Indian rental listings on Rentora!");
        const normalizedReply = isManager
          ? replyText.replace(
              /\]\(\/(?:search(?:\/[^)\s]*)?)?\)/g,
              "](/managers/properties)",
            )
          : replyText;
        const sources = [...collectedSourcesMap.values()];
        return {
          reply: sanitizeAiOutput(normalizedReply),
          properties: isManager ? undefined : collectedProperties,
          searchUrl: isManager ? undefined : collectedSearchUrl,
          ...(sources.length > 0 ? { sources } : {}),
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
          if (isManager) {
            toolOutput = {
              error:
                "Manager accounts cannot search public property listings or use Map Search. Use get_my_rentals_summary to inspect your own listed properties, applications, and leases.",
            };
          } else {
            const safeLatestMessage = [...redactedMessages]
              .reverse()
              .find((m) => m.role === "user")?.content;
            const mergedArgs = await mergeMissingSearchArgsFromMessage(
              args as SearchPropertiesArgs,
              safeLatestMessage,
            );
            const searchResult = await searchPropertiesTool(mergedArgs);
            toolOutput = searchResult.llmResult;
            if (searchResult.cards.length > 0) {
              collectedProperties = searchResult.cards;
            }
            collectedSearchUrl = searchResult.searchUrl;
          }
        } else if (name === "get_property_details") {
          if (isManager) {
            toolOutput = {
              error:
                "Use get_my_rentals_summary to view details for your own managed properties.",
            };
          } else {
            const targetId = Number(args.propertyId);
            toolOutput = await getPropertyDetailsTool(targetId);
          }
        } else if (name === "get_my_rentals_summary") {
          toolOutput = await getMyRentalsSummaryTool(user);
        } else if (name === "search_knowledge_base") {
          const query = typeof args.query === "string" ? args.query : "";
          const limit = typeof args.limit === "number" ? args.limit : 3;
          const articles = searchKnowledgeBase(query, limit);
          for (const article of articles) {
            collectedSourcesMap.set(article.id, {
              id: article.id,
              title: article.title,
            });
          }
          toolOutput = {
            count: articles.length,
            articles,
          };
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
      reply: isManager
        ? "I ran into too many steps trying to look that up. Please try asking a more specific question about your properties, applications, or leases!"
        : "I ran into too many steps trying to look that up. Please try asking a more specific question about a city, budget, or property!",
      properties: isManager ? undefined : collectedProperties,
      searchUrl: isManager ? undefined : collectedSearchUrl,
    };
  } catch (error) {
    console.error("Gemini AI agent error:", error);
    return isManager
      ? {
          reply:
            "I'm having trouble connecting to the AI service right now. Please try again in a moment, or manage your properties from your Manager Dashboard (/managers/properties).",
          fallback: true,
        }
      : {
          reply:
            "I'm having trouble connecting to the AI service right now. Please try again in a moment, or explore listings directly in Map Search.",
          searchUrl: "/search?location=India&placeType=country",
          fallback: true,
        };
  }
}
