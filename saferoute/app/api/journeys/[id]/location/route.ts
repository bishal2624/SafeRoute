import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";
import { isTerminalJourneyStatus } from "@/lib/journeys/state-machine";
import { checkRateLimit } from "@/lib/rate-limit/limiter";
import { updateJourneyLocationSchema } from "@/lib/validation/schemas";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth.errorResponse;

  const rl = checkRateLimit(auth.user.id, {
    keyPrefix: "journey-location",
    limit: 60,
    windowMs: 5 * 60 * 1000,
  });
  if (!rl.allowed) {
    return jsonError(429, "RATE_LIMITED", "Location update rate limit reached.");
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  const parsed = updateJourneyLocationSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid location coordinates.");
  }

  try {
    const journey = await prisma.journey.findUnique({ where: { id } });
    if (!journey || journey.ownerId !== auth.user.id) {
      return jsonError(404, "NOT_FOUND", "Journey not found.");
    }
    if (isTerminalJourneyStatus(journey.status)) {
      return jsonError(409, "JOURNEY_ENDED", "Cannot update location on an ended journey.");
    }

    const now = new Date();
    const retentionHours = Number(process.env.JOURNEY_LOCATION_RETENTION_HOURS || "48");
    const retentionCutoff = new Date(now.getTime() - retentionHours * 60 * 60 * 1000);
    const capturedAt = parsed.data.capturedAt ?? now;

    const point = await prisma.$transaction(async (tx) => {
      const inserted = await tx.journeyLocation.create({
        data: {
          journeyId: id,
          lat: parsed.data.lat,
          lng: parsed.data.lng,
          accuracyMeters: parsed.data.accuracyMeters ?? null,
          capturedAt,
        },
      });

      // Enforce data minimization: prune expired retention records
      await tx.journeyLocation.deleteMany({
        where: {
          createdAt: { lt: retentionCutoff },
        },
      });

      return inserted;
    });

    return NextResponse.json(
      {
        location: {
          id: point.id,
          lat: point.lat,
          lng: point.lng,
          accuracyMeters: point.accuracyMeters,
          capturedAt: point.capturedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    logServerError("journey-location", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to store location ping.");
  }
}
