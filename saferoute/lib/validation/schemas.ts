import { z } from "zod";
import {
  JourneyStatus,
  ModerationActionType,
  ReportCategory,
  ReportStatus,
} from "@prisma/client";

export const coordinateSchema = z.object({
  lat: z.number().finite().min(-85).max(85),
  lng: z.number().finite().min(-180).max(180),
});

export const signUpSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters.")
    .max(60, "Display name must be at most 60 characters."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address.")
    .max(120),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be at most 128 characters.")
    .regex(/[A-Za-z]/, "Password must contain at least one letter.")
    .regex(/[0-9]/, "Password must contain at least one number."),
});

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email address.").max(120),
  password: z.string().min(1, "Password is required.").max(128),
});

export const geocodeSearchSchema = z.object({
  query: z.string().trim().min(2, "Enter at least 2 characters.").max(160),
  mode: z.enum(["live", "demo"]).default("live"),
});

export const routePlanSchema = z.object({
  origin: coordinateSchema.extend({
    label: z.string().trim().min(1).max(180).optional(),
  }),
  destination: coordinateSchema.extend({
    label: z.string().trim().min(1).max(180).optional(),
  }),
  travelMode: z.enum(["walk", "two_wheeler", "drive"]).default("walk"),
  departureContext: z.enum(["daytime", "nighttime"]).default("nighttime"),
  preference: z
    .enum(["safest", "fastest", "balanced", "lower_exposure"])
    .default("balanced"),
  mode: z.enum(["live", "demo"]).default("live"),
  includeDemoReports: z.boolean().default(false),
});

const PII_OR_ACCUSATION_PATTERNS = [
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  /\b(?:\+?\d[\d\s-]{8,14}\d)\b/,
];

export function containsDisallowedPersonalDetails(text: string): boolean {
  return PII_OR_ACCUSATION_PATTERNS.some((pattern) => pattern.test(text));
}

export const reportCategorySchema = z.nativeEnum(ReportCategory);
export const reportStatusSchema = z.nativeEnum(ReportStatus);

export const createReportSchema = z.object({
  category: reportCategorySchema,
  severity: z.coerce.number().int().min(1).max(5),
  description: z
    .string()
    .trim()
    .min(12, "Description must be at least 12 characters.")
    .max(500, "Description must be at most 500 characters.")
    .refine(
      (val) => !containsDisallowedPersonalDetails(val),
      "Do not include phone numbers, emails, or personal identifying details."
    ),
  lat: z.number().finite().min(-85).max(85),
  lng: z.number().finite().min(-180).max(180),
  occurredAt: z.coerce.date().refine(
    (d) => d.getTime() <= Date.now() + 5 * 60 * 1000,
    "Occurrence time cannot be in the future."
  ),
  expiresInHours: z.coerce.number().int().min(1).max(720).nullable().optional(),
  isDemo: z.boolean().default(false),
});

export const updateReportSchema = z.object({
  category: reportCategorySchema.optional(),
  severity: z.coerce.number().int().min(1).max(5).optional(),
  description: z
    .string()
    .trim()
    .min(12, "Description must be at least 12 characters.")
    .max(500, "Description must be at most 500 characters.")
    .refine(
      (val) => !containsDisallowedPersonalDetails(val),
      "Do not include phone numbers, emails, or personal identifying details."
    )
    .optional(),
});

export const reportsQuerySchema = z.object({
  category: reportCategorySchema.optional(),
  status: reportStatusSchema.optional(),
  source: z.enum(["community", "demo", "all"]).default("community"),
  minLat: z.coerce.number().finite().min(-85).max(85).optional(),
  maxLat: z.coerce.number().finite().min(-85).max(85).optional(),
  minLng: z.coerce.number().finite().min(-180).max(180).optional(),
  maxLng: z.coerce.number().finite().min(-180).max(180).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const moderationActionSchema = z.object({
  action: z.nativeEnum(ModerationActionType),
  reason: z.string().trim().min(3).max(300).optional(),
});

export const createJourneySchema = z.object({
  originLabel: z.string().trim().min(1).max(200),
  destinationLabel: z.string().trim().min(1).max(200),
  origin: coordinateSchema,
  destination: coordinateSchema,
  isFreeForm: z.boolean().default(false),
  isDemo: z.boolean().default(false),
  expectedDurationMinutes: z.coerce.number().int().min(5).max(480).default(30),
  routeSummary: z
    .object({
      routeId: z.string().max(80),
      provider: z.string().max(60),
      distanceMeters: z.number().nonnegative(),
      durationSeconds: z.number().nonnegative(),
      exposureTier: z.string().max(60),
      coveragePercent: z.number().min(0).max(100),
      geometry: z.array(coordinateSchema).max(2500).optional(),
    })
    .nullable()
    .optional(),
});

export const updateJourneyLocationSchema = z.object({
  lat: z.number().finite().min(-85).max(85),
  lng: z.number().finite().min(-180).max(180),
  accuracyMeters: z.number().finite().min(0).max(10000).nullable().optional(),
  capturedAt: z.coerce.date().optional(),
});

export const extendJourneySchema = z.object({
  extendMinutes: z.coerce.number().int().min(5).max(180).default(15),
});

export const journeyStatusSchema = z.nativeEnum(JourneyStatus);
