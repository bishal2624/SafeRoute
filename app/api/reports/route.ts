import { NextRequest, NextResponse } from "next/server";
import { ReportSource, ReportStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getSessionUser, isModeratorRole } from "@/lib/auth/session";
import {
  checkCsrfOrFail,
  jsonError,
  logServerError,
  requireAuthenticatedUser,
} from "@/lib/api/http";
import { checkRateLimit } from "@/lib/rate-limit/limiter";
import { createReportSchema, reportsQuerySchema } from "@/lib/validation/schemas";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const rawQuery = {
    category: sp.get("category") ?? undefined,
    status: sp.get("status") ?? undefined,
    source: sp.get("source") ?? "community",
    minLat: sp.get("minLat") ?? undefined,
    maxLat: sp.get("maxLat") ?? undefined,
    minLng: sp.get("minLng") ?? undefined,
    maxLng: sp.get("maxLng") ?? undefined,
    limit: sp.get("limit") ?? undefined,
  };

  const parsed = reportsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid report query parameters.");
  }

  try {
    const viewer = await getSessionUser();
    const isMod = viewer ? isModeratorRole(viewer.role) : false;

    const q = parsed.data;
    // Ordinary users only see UNVERIFIED and RESOLVED reports (never HIDDEN or REJECTED)
    const statusFilter =
      q.status && (isMod || q.status === ReportStatus.UNVERIFIED || q.status === ReportStatus.RESOLVED)
        ? q.status
        : q.status && !isMod
          ? ReportStatus.UNVERIFIED
          : undefined;

    const where = {
      ...(q.category ? { category: q.category } : {}),
      ...(statusFilter
        ? { status: statusFilter }
        : isMod
          ? {}
          : { status: { in: [ReportStatus.UNVERIFIED, ReportStatus.RESOLVED] } }),
      ...(q.source === "community"
        ? { isDemo: false }
        : q.source === "demo"
          ? { isDemo: true }
          : {}),
      ...(q.minLat !== undefined && q.maxLat !== undefined
        ? { lat: { gte: Math.min(q.minLat, q.maxLat), lte: Math.max(q.minLat, q.maxLat) } }
        : {}),
      ...(q.minLng !== undefined && q.maxLng !== undefined
        ? { lng: { gte: Math.min(q.minLng, q.maxLng), lte: Math.max(q.minLng, q.maxLng) } }
        : {}),
    };

    const reports = await prisma.safetyReport.findMany({
      where,
      include: {
        author: { select: { displayName: true } },
        _count: { select: { confirmations: true } },
        ...(viewer
          ? {
              confirmations: {
                where: { userId: viewer.id },
                select: { id: true },
              },
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: q.limit,
    });

    const sanitized = reports.map((r) => ({
      id: r.id,
      category: r.category,
      severity: r.severity,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      occurredAt: r.occurredAt.toISOString(),
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
      status: r.status,
      source: r.source,
      isDemo: r.isDemo,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      authorDisplayName: r.author.displayName,
      isMine: viewer ? r.authorId === viewer.id : false,
      confirmationsCount: r._count.confirmations,
      viewerHasConfirmed:
        "confirmations" in r && Array.isArray(r.confirmations)
          ? r.confirmations.length > 0
          : false,
    }));

    return NextResponse.json({ reports: sanitized });
  } catch (err) {
    logServerError("reports-get", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to retrieve safety reports.");
  }
}

export async function POST(request: NextRequest) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth.errorResponse;

  const rl = checkRateLimit(auth.user.id, {
    keyPrefix: "report-create",
    limit: 12,
    windowMs: 15 * 60 * 1000,
  });
  if (!rl.allowed) {
    return jsonError(
      429,
      "RATE_LIMITED",
      "Report submission limit reached. Please wait before submitting another report.",
      undefined,
      { "Retry-After": String(rl.retryAfterSeconds) }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  const parsed = createReportSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Please check the safety report fields.", {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }

  try {
    const expiresAt = parsed.data.expiresInHours
      ? new Date(Date.now() + parsed.data.expiresInHours * 60 * 60 * 1000)
      : null;

    const created = await prisma.safetyReport.create({
      data: {
        authorId: auth.user.id,
        category: parsed.data.category,
        severity: parsed.data.severity,
        description: parsed.data.description,
        lat: parsed.data.lat,
        lng: parsed.data.lng,
        occurredAt: parsed.data.occurredAt,
        expiresAt,
        status: ReportStatus.UNVERIFIED,
        source: parsed.data.isDemo ? ReportSource.DEMO : ReportSource.COMMUNITY,
        isDemo: parsed.data.isDemo,
      },
      include: {
        author: { select: { displayName: true } },
      },
    });

    return NextResponse.json(
      {
        report: {
          id: created.id,
          category: created.category,
          severity: created.severity,
          description: created.description,
          lat: created.lat,
          lng: created.lng,
          occurredAt: created.occurredAt.toISOString(),
          expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
          status: created.status,
          source: created.source,
          isDemo: created.isDemo,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
          authorDisplayName: created.author.displayName,
          isMine: true,
          confirmationsCount: 0,
          viewerHasConfirmed: false,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    logServerError("reports-post", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to save safety report.");
  }
}
