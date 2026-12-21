import * as z from "zod";
import { PropertyTypeEnum } from "@/lib/constants";

export const propertySchema = z.object({
  name: z.string().min(1, "Name is required"),
  description: z.string().min(1, "Description is required"),
  pricePerMonth: z.coerce
    .number()
    .int("Monthly rent must be a whole number")
    .min(1, "Monthly rent must be at least 1"),
  securityDeposit: z.coerce
    .number()
    .int("Security deposit must be a whole number")
    .min(0, "Security deposit cannot be negative"),
  applicationFee: z.coerce
    .number()
    .int("Application fee must be a whole number")
    .min(0, "Application fee cannot be negative"),
  isPetsAllowed: z.boolean(),
  isParkingIncluded: z.boolean(),
  photoUrls: z
    .array(z.instanceof(File))
    .min(1, "At least one photo is required"),
  amenities: z.array(z.string()).min(1, "At least one amenity is required"),
  highlights: z.array(z.string()).min(1, "At least one highlight is required"),
  beds: z.coerce
    .number()
    .int("Beds must be a whole number")
    .min(0, "Beds cannot be negative")
    .max(10, "Maximum 10 beds"),
  baths: z.coerce
    .number()
    .int("Baths must be a whole number")
    .min(1, "Must have at least 1 bath")
    .max(10, "Maximum 10 baths"),
  squareFeet: z.coerce
    .number()
    .int("Square feet must be a whole number")
    .min(1, "Square feet must be at least 1"),
  propertyType: z.enum(PropertyTypeEnum),
  address: z.string().min(1, "Address is required"),
  city: z.string().min(1, "City is required"),
  state: z.string().min(1, "State is required"),
  country: z.string().min(1, "Country is required"),
  postalCode: z.string().min(1, "Postal code is required"),
});

export type PropertyFormInput = z.input<typeof propertySchema>;
export type PropertyFormData = z.infer<typeof propertySchema>;

export const applicationSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z.email("Invalid email address"),
  phoneNumber: z.string().min(10, "Phone number must be at least 10 digits"),
  message: z.string().optional(),
});

export type ApplicationFormData = z.infer<typeof applicationSchema>;

export const settingsSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z.email("Invalid email address"),
  phoneNumber: z.string().min(10, "Phone number must be at least 10 digits"),
});

export type SettingsFormData = z.infer<typeof settingsSchema>;
