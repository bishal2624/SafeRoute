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

const endBodySchema = z
  .object({
    outcome: z.enum(["safe", "cancel"]).default("safe"),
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

  const parsed = endBodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid journey completion outcome.");
  }
  const outcome = parsed.data?.outcome ?? "safe";

  try {
    const existing = await prisma.journey.findUnique({ where: { id } });
    if (!existing || existing.ownerId !== auth.user.id) {
      return jsonError(404, "NOT_FOUND", "Journey not found.");
    }

    const transition = canTransitionJourney(
      existing.status,
      outcome === "safe" ? "MARK_SAFE" : "END_CANCEL"
    );
    if (!transition.allowed) {
      return jsonError(409, "INVALID_TRANSITION", transition.reason ?? "Journey already ended.");
    }

    const now = new Date();
    const updated = await prisma.journey.update({
      where: { id },
      data: {
        status: transition.nextStatus,
        endedAt: now,
      },
    });

    return NextResponse.json({
      id: updated.id,
      status: updated.status,
      endedAt: updated.endedAt?.toISOString() ?? null,
    });
  } catch (err) {
    logServerError("journey-end", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to end journey.");
  }
}
