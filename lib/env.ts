import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required. Copy .env.example to .env and configure PostgreSQL."),
  AUTH_SECRET: z
    .string()
    .min(32, "AUTH_SECRET must be at least 32 characters long.")
    .refine(
      (val) => !val.includes("REPLACE_WITH"),
      "AUTH_SECRET still contains a placeholder value."
    ),
  OSM_USER_AGENT: z
    .string()
    .min(5)
    .default("SafeRoute-Prototype/1.0 (Hackathon PS01; Team Derek.exe)"),
  GEOCODING_PROVIDER: z.enum(["nominatim", "demo"]).default("nominatim"),
  NOMINATIM_BASE_URL: z.string().url().default("https://nominatim.openstreetmap.org"),
  GOOGLE_MAPS_API_KEY: z
    .string()
    .optional()
    .transform((v) => {
      const trimmed = v?.trim();
      if (!trimmed || trimmed.includes("REPLACE_WITH")) return undefined;
      return trimmed;
    }),
  ROUTING_PROVIDER: z
    .enum(["auto", "google", "valhalla", "osrm-foot", "demo"])
    .default("auto"),
  OSRM_FOOT_BASE_URL: z.string().url().default("https://routing.openstreetmap.de/routed-foot"),
  VALHALLA_BASE_URL: z.string().url().default("https://valhalla1.openstreetmap.de"),
  ENABLE_VALHALLA_ATTRIBUTES: z
    .string()
    .default("true")
    .transform((v) => v === "true"),
  ENABLE_OVERPASS_LIGHTING: z
    .string()
    .default("true")
    .transform((v) => v === "true"),
  OVERPASS_API_URL: z.string().url().default("https://overpass-api.de/api/interpreter"),
  PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(9000),
  PROVIDER_CACHE_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(60),
  ENABLE_DEMO_MODE: z
    .string()
    .default("true")
    .transform((v) => v === "true"),
  JOURNEY_SHARE_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  JOURNEY_LOCATION_RETENTION_HOURS: z.coerce.number().int().min(1).max(720).default(48),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `- ${i.path.join(".") || "env"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid SafeRoute environment configuration:\n${details}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function getGoogleMapsApiKey(): string | undefined {
  const raw = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!raw || raw.includes("REPLACE_WITH")) return undefined;
  return raw;
}

export function resetEnvCacheForTesting() {
  cachedEnv = null;
}
