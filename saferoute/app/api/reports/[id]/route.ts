import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { canEditOrDeleteReport } from "@/lib/auth/session";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";
import { updateReportSchema } from "@/lib/validation/schemas";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  const parsed = updateReportSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid report update payload.");
  }

  try {
    const existing = await prisma.safetyReport.findUnique({ where: { id } });
    if (!existing) {
      return jsonError(404, "NOT_FOUND", "Safety report not found.");
    }
    if (!canEditOrDeleteReport(auth.user, existing.authorId)) {
      return jsonError(403, "FORBIDDEN", "You can only edit your own safety reports.");
    }

    const updated = await prisma.safetyReport.update({
      where: { id },
      data: {
        ...(parsed.data.category ? { category: parsed.data.category } : {}),
        ...(parsed.data.severity !== undefined ? { severity: parsed.data.severity } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      },
    });

    return NextResponse.json({
      report: {
        id: updated.id,
        category: updated.category,
        severity: updated.severity,
        description: updated.description,
        status: updated.status,
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    logServerError("report-patch", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to update report.");
  }
}

export async function DELETE(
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
      return jsonError(403, "FORBIDDEN", "You can only delete your own safety reports.");
    }

    await prisma.safetyReport.delete({ where: { id } });
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    logServerError("report-delete", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to delete report.");
  }
}
