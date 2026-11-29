import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const [communityReportCount, demoReportCount, activeJourneyCount] = await Promise.all([
      prisma.safetyReport.count({ where: { isDemo: false, status: "UNVERIFIED" } }),
      prisma.safetyReport.count({ where: { isDemo: true } }),
      prisma.journey.count({ where: { status: { in: ["ACTIVE", "SOS", "OVERDUE"] } } }),
    ]);

    return NextResponse.json({
      status: "ok",
      database: "connected",
      counts: {
        communityActiveReports: communityReportCount,
        demoSeededReports: demoReportCount,
        activeJourneys: activeJourneyCount,
      },
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { status: "degraded", database: "unreachable" },
      { status: 503 }
    );
  }
}
