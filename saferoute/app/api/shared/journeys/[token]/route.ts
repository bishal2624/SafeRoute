import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { jsonError, logServerError } from "@/lib/api/http";
import {
  evaluateLocationFreshness,
  hashJourneyShareToken,
  resolveEffectiveJourneyStatus,
} from "@/lib/journeys/state-machine";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit/limiter";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const ip = getClientIdentifier(request.headers);
  const rl = checkRateLimit(ip, { keyPrefix: "shared-journey-get", limit: 120, windowMs: 60 * 1000 });
  if (!rl.allowed) {
    return jsonError(429, "RATE_LIMITED", "Too many status checks. Please wait briefly.");
  }

  const { token } = await context.params;
  if (!token || token.length < 16) {
    return jsonError(404, "SHARE_NOT_FOUND", "Shared journey link is invalid.");
  }

  try {
    const tokenHash = hashJourneyShareToken(token);
    const now = new Date();

    const share = await prisma.journeyShare.findUnique({
      where: { tokenHash },
      include: {
        journey: {
          include: {
            locations: {
              orderBy: { capturedAt: "desc" },
              take: 10,
            },
          },
        },
      },
    });

    if (!share) {
      return jsonError(404, "SHARE_NOT_FOUND", "Shared journey link was not found.");
    }
    if (share.revokedAt !== null) {
      return jsonError(
        410,
        "SHARE_REVOKED",
        "This shared journey link has been revoked by its owner."
      );
    }
    if (share.expiresAt.getTime() <= now.getTime()) {
      return jsonError(410, "SHARE_EXPIRED", "This shared journey link has expired.");
    }

    await prisma.journeyShare
      .update({
        where: { id: share.id },
        data: { lastAccessedAt: now },
      })
      .catch(() => undefined);

    const j = share.journey;
    const effectiveStatus = resolveEffectiveJourneyStatus(
      j.status,
      j.expectedArrivalAt,
      share.expiresAt,
      share.revokedAt,
      now
    );

    const latestLoc = j.locations[0] ?? null;
    const locationFreshness = evaluateLocationFreshness(latestLoc?.capturedAt ?? null, now);

    // Strictly omit ownerId, owner email, user profile, or unrelated journeys
    return NextResponse.json({
      sharedJourney: {
        originLabel: j.originLabel,
        destinationLabel: j.destinationLabel,
        originLat: j.originLat,
        originLng: j.originLng,
        destLat: j.destLat,
        destLng: j.destLng,
        isFreeForm: j.isFreeForm,
        isDemo: j.isDemo,
        status: effectiveStatus,
        startedAt: j.startedAt.toISOString(),
        expectedArrivalAt: j.expectedArrivalAt.toISOString(),
        endedAt: j.endedAt?.toISOString() ?? null,
        lastCheckInAt: j.lastCheckInAt?.toISOString() ?? null,
        sosTriggeredAt: j.sosTriggeredAt?.toISOString() ?? null,
        shareExpiresAt: share.expiresAt.toISOString(),
        routeSummary: j.routeSummaryJson,
        locationFreshness,
        locations: j.locations.map((l) => ({
          lat: l.lat,
          lng: l.lng,
          accuracyMeters: l.accuracyMeters,
          capturedAt: l.capturedAt.toISOString(),
        })),
      },
    });
  } catch (err) {
    logServerError("shared-journey-get", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to retrieve shared journey.");
  }
}
