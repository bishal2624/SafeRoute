import { NextRequest, NextResponse } from "next/server";
import { ReportStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { canEditOrDeleteReport } from "@/lib/auth/session";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";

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
    const existing = await prisma.safetyReport.findUnique({ where: { id } });
    if (!existing) {
      return jsonError(404, "NOT_FOUND", "Safety report not found.");
    }
    if (!canEditOrDeleteReport(auth.user, existing.authorId)) {
      return jsonError(
        403,
        "FORBIDDEN",
        "Only the report author or a moderator can mark this report resolved."
      );
    }

    const updated = await prisma.safetyReport.update({
      where: { id },
      data: { status: ReportStatus.RESOLVED },
    });

    return NextResponse.json({
      id: updated.id,
      status: updated.status,
      updatedAt: updated.updatedAt.toISOString(),
    });
  } catch (err) {
    logServerError("report-resolve", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to resolve report.");
  }
}
