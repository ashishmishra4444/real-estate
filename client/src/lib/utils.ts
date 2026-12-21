import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { toast } from "sonner";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatEnumString(str: string) {
  return str.replace(/([A-Z])/g, " $1").trim();
}

export function formatCurrency(
  amount: number | null | undefined,
  decimals = 0,
): string {
  const numericAmount =
    typeof amount === "number" && Number.isFinite(amount) ? amount : 0;

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(numericAmount);
}

export function formatPriceValue(value: number | null, isMin: boolean) {
  if (value === null || value === 0)
    return isMin ? "Any Min Price" : "Any Max Price";

  let formatted: string;
  if (value >= 100000) {
    const lakhValue = Number((value / 100000).toFixed(2));
    formatted = `₹${lakhValue}L`;
  } else if (value >= 1000) {
    const kValue = Number((value / 1000).toFixed(1));
    formatted = `₹${kValue}k`;
  } else {
    formatted = `₹${value}`;
  }

  return isMin ? `${formatted}+` : `<${formatted}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function cleanParams(params: Record<string, any>): Record<string, any> {
  return Object.fromEntries(
    Object.entries(params).filter(
      (
        [_, value], // eslint-disable-line @typescript-eslint/no-unused-vars
      ) =>
        value !== undefined &&
        value !== "any" &&
        value !== "" &&
        (Array.isArray(value) ? value.some((v) => v !== null) : value !== null),
    ),
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildSearchQueryParams(
  filters: Record<string, any>,
): URLSearchParams {
  const cleaned = cleanParams(filters);
  const isAreaSearch =
    cleaned.placeType === "region" || cleaned.placeType === "country";
  const searchParams = new URLSearchParams();

  Object.entries(cleaned).forEach(([key, value]) => {
    if (key === "bbox") return;
    if (key === "placeType" && !isAreaSearch) return;
    if (key === "coordinates" && isAreaSearch) return;
    searchParams.set(
      key,
      Array.isArray(value) ? value.join(",") : value.toString(),
    );
  });

  return searchParams;
}

type MutationMessages = {
  success?: string;
  error: string;
};

export const withToast = async <T>(
  mutationFn: Promise<T>,
  messages: Partial<MutationMessages>,
) => {
  const { success, error } = messages;

  try {
    const result = await mutationFn;
    if (success) toast.success(success);
    return result;
  } catch {
    if (error) toast.error(error);
    return undefined;
  }
};

export interface LocationSuggestion {
  id: string;
  name: string;
  placeName: string;
  placeType:
    | "country"
    | "region"
    | "place"
    | "locality"
    | "neighborhood"
    | "postcode";
  coordinates: [number, number];
  bbox?: [number, number, number, number];
}

export async function searchLocations(
  query: string,
): Promise<LocationSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const params = new URLSearchParams({
    access_token: process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN || "",
    country: "in",
    types: "country,region,place,locality,neighborhood,postcode",
    autocomplete: "true",
    fuzzyMatch: "true",
    limit: "5",
  });

  const response = await fetch(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
      trimmed,
    )}.json?${params.toString()}`,
  );
  if (!response.ok) return [];

  const data = await response.json();
  return (data.features || []).map((feature: any) => ({
    id: feature.id,
    name: feature.text,
    placeName: feature.place_name,
    placeType: feature.place_type?.[0] || "place",
    coordinates: feature.center as [number, number],
    bbox: Array.isArray(feature.bbox)
      ? (feature.bbox as [number, number, number, number])
      : undefined,
  }));
}

export async function geocodeLocation(
  query: string,
): Promise<LocationSuggestion | null> {
  const results = await searchLocations(query);
  return results[0] ?? null;
}

export const createNewUserInDatabase = async (
  user: any,
  idToken: any,
  userRole: string,
  fetchWithBQ: any,
) => {
  const createEndpoint =
    userRole?.toLowerCase() === "manager" ? "/managers" : "/tenants";

  const createUserResponse = await fetchWithBQ({
    url: createEndpoint,
    method: "POST",
    body: {
      cognitoId: user.userId,
      name: user.username,
      email: idToken?.payload?.email || "",
      phoneNumber: "",
    },
  });

  if (createUserResponse.error) {
    throw new Error("Failed to create user record");
  }

  return createUserResponse;
};
