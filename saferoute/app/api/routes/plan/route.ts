import { NextRequest, NextResponse } from "next/server";
import { checkCsrfOrFail, jsonError, logServerError } from "@/lib/api/http";
import { planPedestrianRoutes } from "@/lib/integrations/routing/planner";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit/limiter";
import { routePlanSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const ip = getClientIdentifier(request.headers);
  const rl = checkRateLimit(ip, { keyPrefix: "routes-plan", limit: 20, windowMs: 60 * 1000 });
  if (!rl.allowed) {
    return jsonError(
      429,
      "RATE_LIMITED",
      "Too many route planning requests. Please wait a moment.",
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

  const parsed = routePlanSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid route planning parameters.", {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }

  try {
    const result = await planPedestrianRoutes({
      origin: parsed.data.origin,
      destination: parsed.data.destination,
      travelMode: parsed.data.travelMode,
      departureContext: parsed.data.departureContext,
      preference: parsed.data.preference,
      mode: parsed.data.mode,
      includeDemoReports: parsed.data.includeDemoReports,
    });

    if (!result.ok) {
      const statusMap: Record<string, number> = {
        SAME_POINTS: 400,
        TOO_FAR: 400,
        NO_ROUTE: 404,
        TIMEOUT: 504,
        RATE_LIMITED: 429,
        PROVIDER_ERROR: 502,
      };
      return jsonError(
        statusMap[result.code] ?? 502,
        result.code,
        result.message
      );
    }

    return NextResponse.json(result.data);
  } catch (err) {
    logServerError("routes-plan", err);
    return jsonError(500, "INTERNAL_ERROR", "Failed to plan pedestrian routes.");
  }
}
