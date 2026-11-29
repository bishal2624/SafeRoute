import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";
import { canTransitionJourney } from "@/lib/journeys/state-machine";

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

    const transition = canTransitionJourney(existing.status, "CHECK_IN");
    if (!transition.allowed) {
      return jsonError(409, "INVALID_TRANSITION", transition.reason ?? "Cannot check in.");
    }

    const now = new Date();
    const updated = await prisma.journey.update({
      where: { id },
      data: {
        status: transition.nextStatus,
        lastCheckInAt: now,
      },
    });

    return NextResponse.json({
      id: updated.id,
      status: updated.status,
      lastCheckInAt: updated.lastCheckInAt?.toISOString() ?? null,
    });
  } catch (err) {
    logServerError("journey-checkin", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to record check-in.");
  }
}
