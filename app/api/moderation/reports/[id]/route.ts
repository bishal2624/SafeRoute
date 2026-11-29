import { NextRequest, NextResponse } from "next/server";
import { ModerationActionType, ReportStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireModeratorUser,
} from "@/lib/api/http";
import { moderationActionSchema } from "@/lib/validation/schemas";

const ACTION_TO_STATUS: Record<ModerationActionType, ReportStatus> = {
  HIDE: ReportStatus.HIDDEN,
  REJECT: ReportStatus.REJECTED,
  RESTORE: ReportStatus.UNVERIFIED,
  RESOLVE: ReportStatus.RESOLVED,
};

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const modAuth = await requireModeratorUser();
  if (modAuth.errorResponse) return modAuth.errorResponse;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  const parsed = moderationActionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid moderation action payload.");
  }

  try {
    const existing = await prisma.safetyReport.findUnique({ where: { id } });
    if (!existing) {
      return jsonError(404, "NOT_FOUND", "Safety report not found.");
    }

    const targetStatus = ACTION_TO_STATUS[parsed.data.action];

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.safetyReport.update({
        where: { id },
        data: { status: targetStatus },
      });

      const audit = await tx.moderationAction.create({
        data: {
          reportId: id,
          moderatorId: modAuth.user.id,
          action: parsed.data.action,
          reason: parsed.data.reason ?? null,
        },
      });

      return { updated, audit };
    });

    return NextResponse.json({
      report: {
        id: result.updated.id,
        status: result.updated.status,
      },
      audit: {
        id: result.audit.id,
        action: result.audit.action,
        reason: result.audit.reason,
        createdAt: result.audit.createdAt.toISOString(),
      },
    });
  } catch (err) {
    logServerError("moderation-post", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to record moderation decision.");
  }
}
