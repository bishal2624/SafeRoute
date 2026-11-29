import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { logServerError } from "@/lib/api/http";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (err) {
    logServerError("health-db", err);
    return NextResponse.json(
      { status: "degraded", database: "unreachable" },
      { status: 503 }
    );
  }

  try {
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
  } catch (err) {
    logServerError("health-schema", err);
    const isMissingTable =
      err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2021";
    return NextResponse.json(
      {
        status: "degraded",
        database: isMissingTable ? "schema_not_migrated" : "query_error",
      },
      { status: 503 }
    );
  }
}
