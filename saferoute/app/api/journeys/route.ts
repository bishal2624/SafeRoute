import { NextRequest, NextResponse } from "next/server";
import { JourneyStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";
import { createJourneyShareToken } from "@/lib/journeys/state-machine";
import { checkRateLimit } from "@/lib/rate-limit/limiter";
import { createJourneySchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth.errorResponse;

  const rl = checkRateLimit(auth.user.id, {
    keyPrefix: "journey-create",
    limit: 15,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return jsonError(429, "RATE_LIMITED", "Too many journeys created. Please wait shortly.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  const parsed = createJourneySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Please check journey details.", {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }

  try {
    const now = new Date();
    const expectedArrivalAt = new Date(
      now.getTime() + parsed.data.expectedDurationMinutes * 60 * 1000
    );
    const shareTtlHours = Number(process.env.JOURNEY_SHARE_TTL_HOURS || "24");
    const shareExpiresAt = new Date(now.getTime() + shareTtlHours * 60 * 60 * 1000);
    const { rawToken, tokenHash } = createJourneyShareToken();

    const created = await prisma.$transaction(async (tx) => {
      const journey = await tx.journey.create({
        data: {
          ownerId: auth.user.id,
          originLabel: parsed.data.originLabel,
          destinationLabel: parsed.data.destinationLabel,
          originLat: parsed.data.origin.lat,
          originLng: parsed.data.origin.lng,
          destLat: parsed.data.destination.lat,
          destLng: parsed.data.destination.lng,
          routeSummaryJson: parsed.data.routeSummary
            ? (parsed.data.routeSummary as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          isFreeForm: parsed.data.isFreeForm,
          status: JourneyStatus.ACTIVE,
          expectedArrivalAt,
          startedAt: now,
          lastCheckInAt: now,
          isDemo: parsed.data.isDemo,
        },
      });

      const share = await tx.journeyShare.create({
        data: {
          journeyId: journey.id,
          tokenHash,
          expiresAt: shareExpiresAt,
        },
      });

      return { journey, share };
    });

    return NextResponse.json(
      {
        journey: {
          id: created.journey.id,
          originLabel: created.journey.originLabel,
          destinationLabel: created.journey.destinationLabel,
          originLat: created.journey.originLat,
          originLng: created.journey.originLng,
          destLat: created.journey.destLat,
          destLng: created.journey.destLng,
          isFreeForm: created.journey.isFreeForm,
          isDemo: created.journey.isDemo,
          status: created.journey.status,
          startedAt: created.journey.startedAt.toISOString(),
          expectedArrivalAt: created.journey.expectedArrivalAt.toISOString(),
          lastCheckInAt: created.journey.lastCheckInAt?.toISOString() ?? null,
          routeSummary: created.journey.routeSummaryJson,
        },
        // Plaintext shareToken returned ONCE at creation; only tokenHash is stored in DB.
        shareToken: rawToken,
        shareExpiresAt: created.share.expiresAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (err) {
    logServerError("journeys-post", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to start journey.");
  }
}
