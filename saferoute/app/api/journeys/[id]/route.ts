import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";
import {
  canTransitionJourney,
  evaluateLocationFreshness,
  resolveEffectiveJourneyStatus,
} from "@/lib/journeys/state-machine";
import { extendJourneySchema } from "@/lib/validation/schemas";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  try {
    const now = new Date();
    const journey = await prisma.journey.findUnique({
      where: { id },
      include: {
        shares: { orderBy: { createdAt: "desc" }, take: 1 },
        locations: { orderBy: { capturedAt: "desc" }, take: 25 },
      },
    });

    if (!journey || journey.ownerId !== auth.user.id) {
      return jsonError(404, "NOT_FOUND", "Journey not found.");
    }

    const latestShare = journey.shares[0] ?? null;
    const effectiveStatus = resolveEffectiveJourneyStatus(
      journey.status,
      journey.expectedArrivalAt,
      latestShare?.expiresAt ?? null,
      latestShare?.revokedAt ?? null,
      now
    );

    const latestLoc = journey.locations[0] ?? null;
    return NextResponse.json({
      journey: {
        id: journey.id,
        originLabel: journey.originLabel,
        destinationLabel: journey.destinationLabel,
        originLat: journey.originLat,
        originLng: journey.originLng,
        destLat: journey.destLat,
        destLng: journey.destLng,
        isFreeForm: journey.isFreeForm,
        isDemo: journey.isDemo,
        status: effectiveStatus,
        startedAt: journey.startedAt.toISOString(),
        expectedArrivalAt: journey.expectedArrivalAt.toISOString(),
        endedAt: journey.endedAt?.toISOString() ?? null,
        lastCheckInAt: journey.lastCheckInAt?.toISOString() ?? null,
        sosTriggeredAt: journey.sosTriggeredAt?.toISOString() ?? null,
        routeSummary: journey.routeSummaryJson,
        shareExpiresAt: latestShare?.expiresAt.toISOString() ?? null,
        shareRevokedAt: latestShare?.revokedAt?.toISOString() ?? null,
        locationFreshness: evaluateLocationFreshness(latestLoc?.capturedAt ?? null, now),
        locations: journey.locations.map((l) => ({
          id: l.id,
          lat: l.lat,
          lng: l.lng,
          accuracyMeters: l.accuracyMeters,
          capturedAt: l.capturedAt.toISOString(),
        })),
      },
    });
  } catch (err) {
    logServerError("journey-get", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to load journey.");
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  const parsed = extendJourneySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid extension minutes.");
  }

  try {
    const existing = await prisma.journey.findUnique({ where: { id } });
    if (!existing || existing.ownerId !== auth.user.id) {
      return jsonError(404, "NOT_FOUND", "Journey not found.");
    }

    const transition = canTransitionJourney(existing.status, "EXTEND");
    if (!transition.allowed) {
      return jsonError(409, "INVALID_TRANSITION", transition.reason ?? "Cannot extend journey.");
    }

    const baseTime = Math.max(Date.now(), existing.expectedArrivalAt.getTime());
    const newExpectedArrivalAt = new Date(baseTime + parsed.data.extendMinutes * 60 * 1000);

    const updated = await prisma.journey.update({
      where: { id },
      data: {
        status: transition.nextStatus,
        expectedArrivalAt: newExpectedArrivalAt,
      },
    });

    return NextResponse.json({
      id: updated.id,
      status: updated.status,
      expectedArrivalAt: updated.expectedArrivalAt.toISOString(),
    });
  } catch (err) {
    logServerError("journey-patch", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to extend journey.");
  }
}
