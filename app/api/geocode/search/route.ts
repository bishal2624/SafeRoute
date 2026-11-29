import { NextRequest, NextResponse } from "next/server";
import { checkCsrfOrFail, jsonError, logServerError } from "@/lib/api/http";
import { searchGeocode } from "@/lib/integrations/geocoding/nominatim";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit/limiter";
import { geocodeSearchSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const ip = getClientIdentifier(request.headers);
  const rl = checkRateLimit(ip, { keyPrefix: "geocode", limit: 45, windowMs: 60 * 1000 });
  if (!rl.allowed) {
    return jsonError(
      429,
      "RATE_LIMITED",
      "Too many geocoding searches. Wait a moment or select points on the map.",
      undefined,
      { "Retry-After": String(rl.retryAfterSeconds) }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  const parsed = geocodeSearchSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Enter at least 2 characters to search.");
  }

  try {
    const result = await searchGeocode(parsed.data.query, parsed.data.mode, request.signal);
    if (result.errorCode === "ABORTED") {
      return NextResponse.json({ candidates: [], provider: "nominatim", cached: false });
    }
    if (result.errorCode === "RATE_LIMITED") {
      return jsonError(429, "PROVIDER_RATE_LIMITED", result.errorMessage ?? "Geocoder rate limited.");
    }
    if (result.errorCode === "TIMEOUT") {
      return jsonError(504, "PROVIDER_TIMEOUT", result.errorMessage ?? "Geocoding request timed out.");
    }
    if (result.errorCode === "PROVIDER_ERROR") {
      return jsonError(502, "PROVIDER_ERROR", result.errorMessage ?? "Geocoding provider error.");
    }

    return NextResponse.json(result);
  } catch (err) {
    logServerError("geocode-search", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to process location search.");
  }
}
