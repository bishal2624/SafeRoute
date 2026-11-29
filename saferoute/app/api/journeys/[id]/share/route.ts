import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";
import {
  createJourneyShareToken,
  isTerminalJourneyStatus,
} from "@/lib/journeys/state-machine";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  try {
    const existing = await prisma.journey.findUnique({ where: { id } });
    if (!existing || existing.ownerId !== auth.user.id) {
      return jsonError(404, "NOT_FOUND", "Journey not found.");
    }
    if (isTerminalJourneyStatus(existing.status)) {
      return jsonError(409, "JOURNEY_ENDED", "Cannot create share links for an ended journey.");
    }

    const now = new Date();
    const shareTtlHours = Number(process.env.JOURNEY_SHARE_TTL_HOURS || "24");
    const shareExpiresAt = new Date(now.getTime() + shareTtlHours * 60 * 60 * 1000);
    const { rawToken, tokenHash } = createJourneyShareToken();

    await prisma.$transaction(async (tx) => {
      await tx.journeyShare.updateMany({
        where: { journeyId: id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.journeyShare.create({
        data: {
          journeyId: id,
          tokenHash,
          expiresAt: shareExpiresAt,
        },
      });
    });

    return NextResponse.json(
      {
        shareToken: rawToken,
        shareExpiresAt: shareExpiresAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (err) {
    logServerError("journey-rotate-share", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to create share link.");
  }
}
