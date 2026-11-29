import { NextRequest, NextResponse } from "next/server";
import { JourneyStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";
import { isTerminalJourneyStatus } from "@/lib/journeys/state-machine";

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

    const now = new Date();
    const nextStatus = isTerminalJourneyStatus(existing.status)
      ? existing.status
      : JourneyStatus.REVOKED;

    await prisma.$transaction(async (tx) => {
      await tx.journeyShare.updateMany({
        where: { journeyId: id, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.journey.update({
        where: { id },
        data: {
          status: nextStatus,
          ...(existing.endedAt ? {} : { endedAt: now }),
        },
      });
    });

    return NextResponse.json({
      id,
      status: nextStatus,
      revokedAt: now.toISOString(),
    });
  } catch (err) {
    logServerError("journey-revoke-share", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to revoke share link.");
  }
}
