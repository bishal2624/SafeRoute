import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { jsonError, logServerError, requireModeratorUser } from "@/lib/api/http";

export async function GET() {
  const modAuth = await requireModeratorUser();
  if (modAuth.errorResponse) return modAuth.errorResponse;

  try {
    const [reports, recentActions] = await Promise.all([
      prisma.safetyReport.findMany({
        include: {
          author: { select: { displayName: true } },
          _count: { select: { confirmations: true } },
          moderationActions: {
            include: { moderator: { select: { displayName: true } } },
            orderBy: { createdAt: "desc" },
            take: 3,
          },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.moderationAction.findMany({
        include: {
          moderator: { select: { displayName: true } },
          report: { select: { id: true, category: true, isDemo: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);

    return NextResponse.json({
      reports: reports.map((r) => ({
        id: r.id,
        category: r.category,
        severity: r.severity,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        status: r.status,
        source: r.source,
        isDemo: r.isDemo,
        createdAt: r.createdAt.toISOString(),
        authorDisplayName: r.author.displayName,
        confirmationsCount: r._count.confirmations,
        moderationActions: r.moderationActions.map((a) => ({
          id: a.id,
          action: a.action,
          reason: a.reason,
          moderatorDisplayName: a.moderator.displayName,
          createdAt: a.createdAt.toISOString(),
        })),
      })),
      recentActions: recentActions.map((a) => ({
        id: a.id,
        reportId: a.reportId,
        reportCategory: a.report.category,
        reportIsDemo: a.report.isDemo,
        action: a.action,
        reason: a.reason,
        moderatorDisplayName: a.moderator.displayName,
        createdAt: a.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    logServerError("moderation-list", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to fetch moderation queue.");
  }
}
