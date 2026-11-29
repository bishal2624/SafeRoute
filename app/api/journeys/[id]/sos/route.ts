import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";
import { canTransitionJourney } from "@/lib/journeys/state-machine";

const sosBodySchema = z
  .object({
    action: z.enum(["trigger", "cancel"]).default("trigger"),
  })
  .optional();

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  let body: unknown = {};
  try {
    const text = await request.text();
    if (text.trim().length > 0) body = JSON.parse(text);
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  const parsed = sosBodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid SOS action.");
  }
  const actionType = parsed.data?.action ?? "trigger";

  try {
    const existing = await prisma.journey.findUnique({ where: { id } });
    if (!existing || existing.ownerId !== auth.user.id) {
      return jsonError(404, "NOT_FOUND", "Journey not found.");
    }

    const transition = canTransitionJourney(
      existing.status,
      actionType === "cancel" ? "CANCEL_SOS" : "TRIGGER_SOS"
    );
    if (!transition.allowed) {
      return jsonError(409, "INVALID_TRANSITION", transition.reason ?? "Invalid SOS transition.");
    }

    const now = new Date();
    const updated = await prisma.journey.update({
      where: { id },
      data:
        actionType === "cancel"
          ? { status: transition.nextStatus, sosClearedAt: now }
          : { status: transition.nextStatus, sosTriggeredAt: now, sosClearedAt: null },
    });

    return NextResponse.json({
      id: updated.id,
      status: updated.status,
      sosTriggeredAt: updated.sosTriggeredAt?.toISOString() ?? null,
      sosClearedAt: updated.sosClearedAt?.toISOString() ?? null,
    });
  } catch (err) {
    logServerError("journey-sos", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to update SOS state.");
  }
}
