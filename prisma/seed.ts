import "dotenv/config";
import {
  PrismaClient,
  ReportCategory,
  ReportSource,
  ReportStatus,
  UserRole,
} from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

export async function seedDemoData(targetPrisma: PrismaClient = prisma) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Development demo seed script must not run in production.");
  }

  const seedPassword = process.env.SEED_DEMO_PASSWORD || "DemoSafeRoute!2026";
  const passwordHash = await bcrypt.hash(seedPassword, 10);

  const demoUser = await targetPrisma.user.upsert({
    where: { email: "demo-commuter@saferoute.local" },
    update: {
      displayName: "Demo Commuter",
      passwordHash,
      role: UserRole.USER,
      deletedAt: null,
    },
    create: {
      displayName: "Demo Commuter",
      email: "demo-commuter@saferoute.local",
      passwordHash,
      role: UserRole.USER,
    },
  });

  const demoModerator = await targetPrisma.user.upsert({
    where: { email: "demo-moderator@saferoute.local" },
    update: {
      displayName: "Demo Moderator",
      passwordHash,
      role: UserRole.MODERATOR,
      deletedAt: null,
    },
    create: {
      displayName: "Demo Moderator",
      email: "demo-moderator@saferoute.local",
      passwordHash,
      role: UserRole.MODERATOR,
    },
  });

  // Reset previous synthetic demonstration reports & journeys idempotently
  await targetPrisma.safetyReport.deleteMany({
    where: { isDemo: true },
  });
  await targetPrisma.journey.deleteMany({
    where: { isDemo: true },
  });

  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 60 * 60 * 1000);
  const hoursFromNow = (h: number) => new Date(now + h * 60 * 60 * 1000);

  const syntheticReports = [
    {
      authorId: demoUser.id,
      category: ReportCategory.POOR_LIGHTING,
      severity: 4,
      description:
        "[SYNTHETIC DEMO] Three consecutive street lamps reported out along the synthetic canal alley connector.",
      lat: 18.5174,
      lng: 73.8459,
      occurredAt: hoursAgo(6),
      expiresAt: null,
      status: ReportStatus.UNVERIFIED,
      source: ReportSource.DEMO,
      isDemo: true,
    },
    {
      authorId: demoUser.id,
      category: ReportCategory.OBSTRUCTION,
      severity: 3,
      description:
        "[SYNTHETIC DEMO] Temporary utility trench fencing narrows the synthetic underpass sidewalk.",
      lat: 18.5199,
      lng: 73.8529,
      occurredAt: hoursAgo(10),
      expiresAt: hoursFromNow(72),
      status: ReportStatus.UNVERIFIED,
      source: ReportSource.DEMO,
      isDemo: true,
    },
    {
      authorId: demoUser.id,
      category: ReportCategory.UNSAFE_CROSSING,
      severity: 4,
      description:
        "[SYNTHETIC DEMO] Unmarked multi-lane crossing without pedestrian signal near synthetic south arterial.",
      lat: 18.5192,
      lng: 73.8608,
      occurredAt: hoursAgo(18),
      expiresAt: null,
      status: ReportStatus.UNVERIFIED,
      source: ReportSource.DEMO,
      isDemo: true,
    },
    {
      authorId: demoUser.id,
      category: ReportCategory.ROAD_HAZARD,
      severity: 2,
      description:
        "[SYNTHETIC DEMO] Uneven paving slabs near synthetic station ramp (resolved demonstration item).",
      lat: 18.5232,
      lng: 73.8695,
      occurredAt: hoursAgo(30),
      expiresAt: null,
      status: ReportStatus.RESOLVED,
      source: ReportSource.DEMO,
      isDemo: true,
    },
    {
      authorId: demoUser.id,
      category: ReportCategory.OTHER,
      severity: 2,
      description:
        "[SYNTHETIC DEMO] Low-footfall late-evening corner observed near synthetic transit junction.",
      lat: 18.5181,
      lng: 73.8645,
      occurredAt: hoursAgo(4),
      expiresAt: hoursFromNow(48),
      status: ReportStatus.UNVERIFIED,
      source: ReportSource.DEMO,
      isDemo: true,
    },
  ];

  const createdReports = [];
  for (const r of syntheticReports) {
    const created = await targetPrisma.safetyReport.create({ data: r });
    createdReports.push(created);
  }

  // Add one peer confirmation on the first synthetic lighting report
  if (createdReports[0]) {
    await targetPrisma.reportConfirmation.create({
      data: {
        reportId: createdReports[0].id,
        userId: demoModerator.id,
      },
    });
  }

  return {
    demoUserEmail: demoUser.email,
    demoModeratorEmail: demoModerator.email,
    reportsCreated: createdReports.length,
  };
}

if (require.main === module) {
  seedDemoData()
    .then((summary) => {
      console.log("SafeRoute demo seed complete:", summary);
    })
    .catch((err) => {
      console.error("Failed to seed demo data:", err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
