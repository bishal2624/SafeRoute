import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { jsonError, logServerError, requireAuthenticatedUser } from "@/lib/api/http";
import {
  evaluateLocationFreshness,
  resolveEffectiveJourneyStatus,
} from "@/lib/journeys/state-machine";

export async function GET() {
  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const now = new Date();
    const journeys = await prisma.journey.findMany({
      where: { ownerId: auth.user.id },
      include: {
        shares: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        locations: {
          orderBy: { capturedAt: "desc" },
          take: 1,
        },
      },
      orderBy: { startedAt: "desc" },
      take: 25,
    });

    const formatted = journeys.map((j) => {
      const latestShare = j.shares[0] ?? null;
      const latestLoc = j.locations[0] ?? null;
      const effectiveStatus = resolveEffectiveJourneyStatus(
        j.status,
        j.expectedArrivalAt,
        latestShare?.expiresAt ?? null,
        latestShare?.revokedAt ?? null,
        now
      );

      const hasActiveShare =
        latestShare !== null &&
        latestShare.revokedAt === null &&
        latestShare.expiresAt.getTime() > now.getTime() &&
        effectiveStatus !== "COMPLETED_SAFE" &&
        effectiveStatus !== "CANCELLED" &&
        effectiveStatus !== "REVOKED" &&
        effectiveStatus !== "EXPIRED";

      return {
        id: j.id,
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
        hasActiveShare,
        shareExpiresAt: latestShare?.expiresAt.toISOString() ?? null,
        shareRevokedAt: latestShare?.revokedAt?.toISOString() ?? null,
        latestLocation: latestLoc
          ? {
              lat: latestLoc.lat,
              lng: latestLoc.lng,
              accuracyMeters: latestLoc.accuracyMeters,
              capturedAt: latestLoc.capturedAt.toISOString(),
            }
          : null,
        locationFreshness: evaluateLocationFreshness(latestLoc?.capturedAt ?? null, now),
        routeSummary: j.routeSummaryJson,
      };
    });

    return NextResponse.json({ journeys: formatted });
  } catch (err) {
    logServerError("journeys-mine", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to fetch your journeys.");
  }
}
