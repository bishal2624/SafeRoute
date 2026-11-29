import { NextRequest, NextResponse } from "next/server";
import { ConfirmationType, Prisma, ReportStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";
import { checkRateLimit } from "@/lib/rate-limit/limiter";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth.errorResponse;

  const rl = checkRateLimit(auth.user.id, {
    keyPrefix: "report-confirm",
    limit: 30,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return jsonError(429, "RATE_LIMITED", "Confirmation rate limit reached.");
  }

  const { id } = await context.params;

  try {
    const report = await prisma.safetyReport.findUnique({ where: { id } });
    if (!report) {
      return jsonError(404, "NOT_FOUND", "Safety report not found.");
    }
    if (report.status !== ReportStatus.UNVERIFIED) {
      return jsonError(
        409,
        "REPORT_NOT_ACTIVE",
        "Only active unverified reports can receive peer confirmations."
      );
    }

    await prisma.reportConfirmation.create({
      data: {
        reportId: id,
        userId: auth.user.id,
        type: ConfirmationType.STILL_PRESENT,
      },
    });

    const count = await prisma.reportConfirmation.count({ where: { reportId: id } });
    return NextResponse.json({ confirmed: true, confirmationsCount: count }, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return jsonError(
        409,
        "ALREADY_CONFIRMED",
        "You have already confirmed this report."
      );
    }
    logServerError("report-confirm", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to record confirmation.");
  }
}
