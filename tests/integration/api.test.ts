import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Prisma, UserRole } from "@prisma/client";

// Point Prisma strictly to the isolated test database before importing app modules
const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://saferoute:saferoute_local_dev@127.0.0.1:55432/saferoute_test?schema=public";

if (!TEST_DB_URL.includes("saferoute_test")) {
  throw new Error("Integration tests refuse to run without TEST_DATABASE_URL pointing to saferoute_test.");
}
process.env.DATABASE_URL = TEST_DB_URL;
process.env.AUTH_SECRET =
  process.env.AUTH_SECRET || "test_auth_secret_at_least_32_characters_long_12345";

// Mock next/headers cookie store in-memory per test context
const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
    set: (name: string, value: string, options?: { expires?: Date }) => {
      if (!value || (options?.expires && options.expires.getTime() <= Date.now())) {
        cookieJar.delete(name);
      } else {
        cookieJar.set(name, value);
      }
    },
  }),
}));

import { prisma } from "@/lib/db/prisma";
import { hashPassword } from "@/lib/auth/password";
import { clearRateLimitsForTesting } from "@/lib/rate-limit/limiter";

import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as signinPost } from "@/app/api/auth/signin/route";
import { POST as signoutPost } from "@/app/api/auth/signout/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as reportsGet, POST as reportsPost } from "@/app/api/reports/route";
import { PATCH as reportPatch, DELETE as reportDelete } from "@/app/api/reports/[id]/route";
import { POST as reportConfirmPost } from "@/app/api/reports/[id]/confirm/route";
import { POST as reportResolvePost } from "@/app/api/reports/[id]/resolve/route";
import { POST as moderatePost } from "@/app/api/moderation/reports/[id]/route";
import { POST as planRoutesPost } from "@/app/api/routes/plan/route";
import { POST as journeysPost } from "@/app/api/journeys/route";
import { GET as journeyGet } from "@/app/api/journeys/[id]/route";
import { POST as journeyLocationPost } from "@/app/api/journeys/[id]/location/route";
import { POST as journeyCheckInPost } from "@/app/api/journeys/[id]/check-in/route";
import { POST as journeySosPost } from "@/app/api/journeys/[id]/sos/route";
import { POST as journeyEndPost } from "@/app/api/journeys/[id]/end/route";
import { POST as journeyRevokePost } from "@/app/api/journeys/[id]/revoke-share/route";
import { GET as sharedJourneyGet } from "@/app/api/shared/journeys/[token]/route";

function makeJsonReq(url: string, method: string, body?: unknown, headers?: Record<string, string>) {
  return new NextRequest(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("SafeRoute API Integration Suite (PostgreSQL saferoute_test)", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    cookieJar.clear();
    clearRateLimitsForTesting();
    vi.restoreAllMocks();

    await prisma.moderationAction.deleteMany();
    await prisma.reportConfirmation.deleteMany();
    await prisma.safetyReport.deleteMany();
    await prisma.journeyLocation.deleteMany();
    await prisma.journeyShare.deleteMany();
    await prisma.journey.deleteMany();
    await prisma.session.deleteMany();
    await prisma.cachedProviderResponse.deleteMany();
    await prisma.user.deleteMany();
  });

  it("handles signup, signin, generic auth errors, and signout", async () => {
    const resSignup = await signupPost(
      makeJsonReq("http://localhost:3000/api/auth/signup", "POST", {
        displayName: "Alice",
        email: "alice@test.local",
        password: "Password123",
      })
    );
    expect(resSignup.status).toBe(201);
    const signupJson = (await resSignup.json()) as { user: { email: string } };
    expect(signupJson.user.email).toBe("alice@test.local");

    const meRes = await meGet();
    const meJson = (await meRes.json()) as { user: { email: string } | null };
    expect(meJson.user?.email).toBe("alice@test.local");

    await signoutPost(makeJsonReq("http://localhost:3000/api/auth/signout", "POST"));
    const meAfterSignout = await (await meGet()).json();
    expect(meAfterSignout.user).toBeNull();

    // Generic failure on nonexistent account vs wrong password
    const badMissing = await signinPost(
      makeJsonReq("http://localhost:3000/api/auth/signin", "POST", {
        email: "nobody@test.local",
        password: "Password123",
      })
    );
    const badWrongPw = await signinPost(
      makeJsonReq("http://localhost:3000/api/auth/signin", "POST", {
        email: "alice@test.local",
        password: "WrongPassword99",
      })
    );
    expect(badMissing.status).toBe(401);
    expect(badWrongPw.status).toBe(401);
    const j1 = await badMissing.json();
    const j2 = await badWrongPw.json();
    expect(j1.error.message).toBe(j2.error.message);
  });

  it("enforces auth, validation, ownership, unique confirmations, and moderator-only actions on reports", async () => {
    // 1. Unauthenticated creation rejected
    const unauthRes = await reportsPost(
      makeJsonReq("http://localhost:3000/api/reports", "POST", {
        category: "POOR_LIGHTING",
        severity: 4,
        description: "Dark alley stretch near demo junction.",
        lat: 18.52,
        lng: 73.85,
        occurredAt: new Date(Date.now() - 10000).toISOString(),
      })
    );
    expect(unauthRes.status).toBe(401);

    // Sign up user 1
    await signupPost(
      makeJsonReq("http://localhost:3000/api/auth/signup", "POST", {
        displayName: "User One",
        email: "u1@test.local",
        password: "Password123",
      })
    );

    // 2. Reject invalid PII report
    const piiRes = await reportsPost(
      makeJsonReq("http://localhost:3000/api/reports", "POST", {
        category: "OTHER",
        severity: 3,
        description: "Call +91 9876543210 for details near street corner.",
        lat: 18.52,
        lng: 73.85,
        occurredAt: new Date(Date.now() - 10000).toISOString(),
      })
    );
    expect(piiRes.status).toBe(400);

    // 3. Valid report creation
    const createRes = await reportsPost(
      makeJsonReq("http://localhost:3000/api/reports", "POST", {
        category: "POOR_LIGHTING",
        severity: 4,
        description: "Three street lamps out along the northern pedestrian lane.",
        lat: 18.5205,
        lng: 73.8568,
        occurredAt: new Date(Date.now() - 60000).toISOString(),
      })
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as { report: { id: string; status: string } };
    expect(createdJson.report.status).toBe("UNVERIFIED");
    const reportId = createdJson.report.id;

    // Retrieval works
    const listRes = await reportsGet(
      new NextRequest("http://localhost:3000/api/reports?source=community")
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { reports: Array<{ id: string }> };
    expect(listJson.reports.some((r) => r.id === reportId)).toBe(true);

    // Sign up user 2
    cookieJar.clear();
    await signupPost(
      makeJsonReq("http://localhost:3000/api/auth/signup", "POST", {
        displayName: "User Two",
        email: "u2@test.local",
        password: "Password123",
      })
    );

    // 4. Ownership enforced: User 2 cannot patch, resolve, or delete User 1's report
    const patchForbidden = await reportPatch(
      makeJsonReq(`http://localhost:3000/api/reports/${reportId}`, "PATCH", { severity: 1 }),
      { params: Promise.resolve({ id: reportId }) }
    );
    expect(patchForbidden.status).toBe(403);

    const deleteForbidden = await reportDelete(
      makeJsonReq(`http://localhost:3000/api/reports/${reportId}`, "DELETE"),
      { params: Promise.resolve({ id: reportId }) }
    );
    expect(deleteForbidden.status).toBe(403);

    // 5. Confirmation uniqueness: first succeeds, second 409
    const conf1 = await reportConfirmPost(
      makeJsonReq(`http://localhost:3000/api/reports/${reportId}/confirm`, "POST"),
      { params: Promise.resolve({ id: reportId }) }
    );
    expect(conf1.status).toBe(201);

    const conf2 = await reportConfirmPost(
      makeJsonReq(`http://localhost:3000/api/reports/${reportId}/confirm`, "POST"),
      { params: Promise.resolve({ id: reportId }) }
    );
    expect(conf2.status).toBe(409);

    // 6. Ordinary user blocked from moderation API
    const modDenied = await moderatePost(
      makeJsonReq(`http://localhost:3000/api/moderation/reports/${reportId}`, "POST", {
        action: "HIDE",
        reason: "Testing auth",
      }),
      { params: Promise.resolve({ id: reportId }) }
    );
    expect(modDenied.status).toBe(403);

    // 7. Create Moderator and apply moderation with audit trail
    const modPassHash = await hashPassword("ModPassword123");
    await prisma.user.create({
      data: {
        displayName: "Mod One",
        email: "mod@test.local",
        passwordHash: modPassHash,
        role: UserRole.MODERATOR,
      },
    });
    cookieJar.clear();
    await signinPost(
      makeJsonReq("http://localhost:3000/api/auth/signin", "POST", {
        email: "mod@test.local",
        password: "ModPassword123",
      })
    );

    const modOk = await moderatePost(
      makeJsonReq(`http://localhost:3000/api/moderation/reports/${reportId}`, "POST", {
        action: "HIDE",
        reason: "Duplicate observation verified by moderator.",
      }),
      { params: Promise.resolve({ id: reportId }) }
    );
    expect(modOk.status).toBe(200);

    const auditCount = await prisma.moderationAction.count({ where: { reportId } });
    expect(auditCount).toBe(1);

    // Restore then resolve as moderator
    await moderatePost(
      makeJsonReq(`http://localhost:3000/api/moderation/reports/${reportId}`, "POST", {
        action: "RESTORE",
      }),
      { params: Promise.resolve({ id: reportId }) }
    );
    const resolveOk = await reportResolvePost(
      makeJsonReq(`http://localhost:3000/api/reports/${reportId}/resolve`, "POST"),
      { params: Promise.resolve({ id: reportId }) }
    );
    expect(resolveOk.status).toBe(200);
  });

  it("plans demo routes cleanly and handles mocked live routing failures honestly", async () => {
    // Demo mode succeeds deterministically offline
    const demoRes = await planRoutesPost(
      makeJsonReq("http://localhost:3000/api/routes/plan", "POST", {
        origin: { lat: 18.5152, lng: 73.8424 },
        destination: { lat: 18.5285, lng: 73.8742 },
        departureContext: "nighttime",
        preference: "lower_exposure",
        mode: "demo",
      })
    );
    expect(demoRes.status).toBe(200);
    const demoJson = (await demoRes.json()) as {
      providerUsed: string;
      routes: Array<{ isDemo: boolean; evaluation: { exposureIndex: number } }>;
    };
    expect(demoJson.providerUsed).toBe("demo-synthetic-graph");
    expect(demoJson.routes.length).toBeGreaterThanOrEqual(2);
    expect(demoJson.routes[0]!.isDemo).toBe(true);

    // Mock live fetch failure -> must NOT fabricate straight-line route!
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Simulated network down"));
    const liveFailRes = await planRoutesPost(
      makeJsonReq("http://localhost:3000/api/routes/plan", "POST", {
        origin: { lat: 18.5177, lng: 73.8415 },
        destination: { lat: 18.5289, lng: 73.8744 },
        travelMode: "walk",
        departureContext: "nighttime",
        preference: "balanced",
        mode: "live",
      })
    );
    expect(liveFailRes.status).toBe(502);
  });

  it("integrates Google Routes API without caching its responses, falls back when key is missing, and isolates OSM caches by travelMode", async () => {
    const fcOrigin = { lat: 18.5177, lng: 73.8415 };
    const puneStation = { lat: 18.5289, lng: 73.8744 };

    // 1. Seed a community hazard near the route so safety scoring evaluates Google routes
    await signupPost(
      makeJsonReq("http://localhost:3000/api/auth/signup", "POST", {
        displayName: "Pune Commuter",
        email: "pune@test.local",
        password: "Password123",
      })
    );
    await reportsPost(
      makeJsonReq("http://localhost:3000/api/reports", "POST", {
        category: "UNSAFE_CROSSING",
        severity: 4,
        description: "Busy un-signalized junction along NH 753F test corridor.",
        lat: 18.5205,
        lng: 73.8545,
        occurredAt: new Date(Date.now() - 60000).toISOString(),
      })
    );

    // 2. With GOOGLE_MAPS_API_KEY set, test TWO_WHEELER (~15 min, 5.2 km) via mocked Google Routes
    const prevKey = process.env.GOOGLE_MAPS_API_KEY;
    const prevProvider = process.env.ROUTING_PROVIDER;
    process.env.GOOGLE_MAPS_API_KEY = "AIzaTestIntegrationKeyDoNotUse";
    process.env.ROUTING_PROVIDER = "google";

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("routes.googleapis.com")) {
        return new Response(
          JSON.stringify({
            routes: [
              {
                distanceMeters: 5200,
                duration: "900s", // 15 min matching Google Maps screenshot
                polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" },
              },
              {
                distanceMeters: 5400,
                duration: "1020s", // 17 min alternative
                polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      // Valhalla trace_attributes or Overpass unreachable in isolated test
      throw new Error("Mocked non-Google upstream unavailable");
    });

    try {
      const googleRes = await planRoutesPost(
        makeJsonReq("http://localhost:3000/api/routes/plan", "POST", {
          origin: fcOrigin,
          destination: puneStation,
          travelMode: "two_wheeler",
          departureContext: "nighttime",
          preference: "balanced",
          mode: "live",
        })
      );
      expect(googleRes.status).toBe(200);
      const gJson = (await googleRes.json()) as {
        providerUsed: string;
        travelMode: string;
        cached: boolean;
        routes: Array<{ distanceMeters: number; durationSeconds: number }>;
      };
      expect(gJson.providerUsed).toBe("google-routes");
      expect(gJson.travelMode).toBe("two_wheeler");
      expect(gJson.cached).toBe(false);
      expect(gJson.routes[0]!.distanceMeters).toBe(5200);
      expect(gJson.routes[0]!.durationSeconds).toBe(900);

      // Verify Google Maps responses are NEVER cached in CachedProviderResponse
      const googleCacheCount = await prisma.cachedProviderResponse.count({
        where: { provider: "google-routes" },
      });
      expect(googleCacheCount).toBe(0);

      // 3. Missing key graceful fallback to Valhalla
      delete process.env.GOOGLE_MAPS_API_KEY;
      fetchMock.mockImplementation(async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/route")) {
          return new Response(
            JSON.stringify({
              trip: {
                summary: { length: 5.12, time: 930 },
                legs: [{ shape: "o~xpB_oqaM??", maneuvers: [] }],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        throw new Error("Trace unavailable");
      });

      const fallbackRes = await planRoutesPost(
        makeJsonReq("http://localhost:3000/api/routes/plan", "POST", {
          origin: fcOrigin,
          destination: puneStation,
          travelMode: "two_wheeler",
          departureContext: "nighttime",
          preference: "balanced",
          mode: "live",
        })
      );
      expect(fallbackRes.status).toBe(200);
      const fbJson = (await fallbackRes.json()) as {
        providerUsed: string;
        providerNotice: string | null;
        cached: boolean;
        routes: Array<{ distanceMeters: number; durationSeconds: number }>;
      };
      expect(fbJson.providerUsed).toBe("valhalla");
      expect(fbJson.providerNotice).toContain("GOOGLE_MAPS_API_KEY");
      expect(fbJson.routes[0]!.distanceMeters).toBe(5120);
      expect(fbJson.routes[0]!.durationSeconds).toBe(930);

      // 4. Repeat call hits Valhalla cache, while changing travelMode to 'walk' does NOT reuse two_wheeler cache!
      const cachedHit = await planRoutesPost(
        makeJsonReq("http://localhost:3000/api/routes/plan", "POST", {
          origin: fcOrigin,
          destination: puneStation,
          travelMode: "two_wheeler",
          departureContext: "nighttime",
          preference: "balanced",
          mode: "live",
        })
      );
      expect((await cachedHit.json()).cached).toBe(true);

      fetchMock.mockImplementation(async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/route")) {
          return new Response(
            JSON.stringify({
              trip: {
                summary: { length: 4.28, time: 3084 }, // ~51 min walking
                legs: [{ shape: "o~xpB_oqaM??", maneuvers: [] }],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        throw new Error("Trace unavailable");
      });

      const walkFresh = await planRoutesPost(
        makeJsonReq("http://localhost:3000/api/routes/plan", "POST", {
          origin: fcOrigin,
          destination: puneStation,
          travelMode: "walk",
          departureContext: "nighttime",
          preference: "balanced",
          mode: "live",
        })
      );
      const walkJson = (await walkFresh.json()) as {
        cached: boolean;
        travelMode: string;
        routes: Array<{ durationSeconds: number }>;
      };
      expect(walkJson.cached).toBe(false);
      expect(walkJson.travelMode).toBe("walk");
      expect(walkJson.routes[0]!.durationSeconds).toBe(3084);

      // 5. Verify "safest" priority selects lowest modeled exposure over faster corridor and reports insufficient coverage honestly
      const safestDemoRes = await planRoutesPost(
        makeJsonReq("http://localhost:3000/api/routes/plan", "POST", {
          origin: { lat: 18.5152, lng: 73.8424 },
          destination: { lat: 18.5285, lng: 73.8742 },
          travelMode: "walk",
          departureContext: "nighttime",
          preference: "safest",
          mode: "demo",
        })
      );
      expect(safestDemoRes.status).toBe(200);
      const safestDemoJson = (await safestDemoRes.json()) as {
        preference: string;
        safestRecommendation: {
          recommendedRouteId: string;
          label: string;
          reason: string;
        } | null;
        routes: Array<{ id: string; rank: number; evaluation: { exposureIndex: number } }>;
      };
      expect(safestDemoJson.preference).toBe("safest");
      expect(safestDemoJson.safestRecommendation).not.toBeNull();
      expect(safestDemoJson.safestRecommendation?.label).toBe("Safest available option");
      expect(safestDemoJson.routes[0]!.id).toBe(
        safestDemoJson.safestRecommendation?.recommendedRouteId
      );

      // Switch to fastest on the same demo corridor and verify fastest travel time leads
      const fastestDemoRes = await planRoutesPost(
        makeJsonReq("http://localhost:3000/api/routes/plan", "POST", {
          origin: { lat: 18.5152, lng: 73.8424 },
          destination: { lat: 18.5285, lng: 73.8742 },
          travelMode: "walk",
          departureContext: "nighttime",
          preference: "fastest",
          mode: "demo",
        })
      );
      expect(fastestDemoRes.status).toBe(200);
      const fastestDemoJson = (await fastestDemoRes.json()) as {
        preference: string;
        safestRecommendation: unknown;
        routes: Array<{ durationSeconds: number }>;
      };
      expect(fastestDemoJson.preference).toBe("fastest");
      expect(fastestDemoJson.safestRecommendation).toBeNull();
      expect(fastestDemoJson.routes[0]!.durationSeconds).toBeLessThanOrEqual(
        fastestDemoJson.routes[1]!.durationSeconds
      );

      // In live mode with unavailable trace/lighting attributes, safest communicates insufficient coverage explicitly
      const safestLiveRes = await planRoutesPost(
        makeJsonReq("http://localhost:3000/api/routes/plan", "POST", {
          origin: fcOrigin,
          destination: puneStation,
          travelMode: "walk",
          departureContext: "nighttime",
          preference: "safest",
          mode: "live",
        })
      );
      expect(safestLiveRes.status).toBe(200);
      const safestLiveJson = (await safestLiveRes.json()) as {
        safestRecommendation: {
          hasInsufficientData: boolean;
          uncertaintyDisclosure: string | null;
        } | null;
      };
      expect(safestLiveJson.safestRecommendation?.hasInsufficientData).toBe(true);
      expect(safestLiveJson.safestRecommendation?.uncertaintyDisclosure).toContain("Insufficient safety data");
    } finally {
      if (prevKey !== undefined) process.env.GOOGLE_MAPS_API_KEY = prevKey;
      else delete process.env.GOOGLE_MAPS_API_KEY;
      if (prevProvider !== undefined) process.env.ROUTING_PROVIDER = prevProvider;
      else delete process.env.ROUTING_PROVIDER;
    }
  });

  it("handles full journey lifecycle, private authorization, SOS, location validation, and share revocation", async () => {
    // Owner signs up
    await signupPost(
      makeJsonReq("http://localhost:3000/api/auth/signup", "POST", {
        displayName: "Journey Owner",
        email: "owner@test.local",
        password: "Password123",
      })
    );

    const createJ = await journeysPost(
      makeJsonReq("http://localhost:3000/api/journeys", "POST", {
        originLabel: "North Gate",
        destinationLabel: "Station",
        origin: { lat: 18.5152, lng: 73.8424 },
        destination: { lat: 18.5285, lng: 73.8742 },
        isFreeForm: true,
        expectedDurationMinutes: 30,
      })
    );
    expect(createJ.status).toBe(201);
    const createdJson = (await createJ.json()) as {
      journey: { id: string };
      shareToken: string;
    };
    const journeyId = createdJson.journey.id;
    const shareToken = createdJson.shareToken;
    expect(shareToken.length).toBeGreaterThanOrEqual(32);

    // Verify stored token is hashed, not plaintext
    const shareRow = await prisma.journeyShare.findFirst({ where: { journeyId } });
    expect(shareRow?.tokenHash).not.toBe(shareToken);

    // Invalid location rejected
    const badLoc = await journeyLocationPost(
      makeJsonReq(`http://localhost:3000/api/journeys/${journeyId}/location`, "POST", {
        lat: 999,
        lng: 73.85,
      }),
      { params: Promise.resolve({ id: journeyId }) }
    );
    expect(badLoc.status).toBe(400);

    // Stale old location stored -> reflected as stale on public share
    const oldCapturedAt = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const okLoc = await journeyLocationPost(
      makeJsonReq(`http://localhost:3000/api/journeys/${journeyId}/location`, "POST", {
        lat: 18.519,
        lng: 73.85,
        accuracyMeters: 14,
        capturedAt: oldCapturedAt,
      }),
      { params: Promise.resolve({ id: journeyId }) }
    );
    expect(okLoc.status).toBe(201);

    // Trigger SOS
    const sosRes = await journeySosPost(
      makeJsonReq(`http://localhost:3000/api/journeys/${journeyId}/sos`, "POST", {
        action: "trigger",
      }),
      { params: Promise.resolve({ id: journeyId }) }
    );
    expect(sosRes.status).toBe(200);

    // Unauthenticated shared viewer sees SOS & stale ping, without owner email/id
    cookieJar.clear();
    const sharedRes = await sharedJourneyGet(
      new NextRequest(`http://localhost:3000/api/shared/journeys/${shareToken}`),
      { params: Promise.resolve({ token: shareToken }) }
    );
    expect(sharedRes.status).toBe(200);
    const sharedJson = (await sharedRes.json()) as {
      sharedJourney: Record<string, unknown> & {
        status: string;
        locationFreshness: { isStale: boolean };
      };
    };
    expect(sharedJson.sharedJourney.status).toBe("SOS");
    expect(sharedJson.sharedJourney.locationFreshness.isStale).toBe(true);
    expect(sharedJson.sharedJourney.ownerId).toBeUndefined();
    expect(sharedJson.sharedJourney.email).toBeUndefined();

    // Other user cannot access private journey endpoint
    await signupPost(
      makeJsonReq("http://localhost:3000/api/auth/signup", "POST", {
        displayName: "Intruder",
        email: "intruder@test.local",
        password: "Password123",
      })
    );
    const privateDenied = await journeyGet(
      new NextRequest(`http://localhost:3000/api/journeys/${journeyId}`),
      { params: Promise.resolve({ id: journeyId }) }
    );
    expect(privateDenied.status).toBe(404);

    // Sign back in as owner, cancel SOS, check in, mark safe, then revoke share
    cookieJar.clear();
    await signinPost(
      makeJsonReq("http://localhost:3000/api/auth/signin", "POST", {
        email: "owner@test.local",
        password: "Password123",
      })
    );
    await journeySosPost(
      makeJsonReq(`http://localhost:3000/api/journeys/${journeyId}/sos`, "POST", {
        action: "cancel",
      }),
      { params: Promise.resolve({ id: journeyId }) }
    );
    const checkInRes = await journeyCheckInPost(
      makeJsonReq(`http://localhost:3000/api/journeys/${journeyId}/check-in`, "POST"),
      { params: Promise.resolve({ id: journeyId }) }
    );
    expect(checkInRes.status).toBe(200);

    const endRes = await journeyEndPost(
      makeJsonReq(`http://localhost:3000/api/journeys/${journeyId}/end`, "POST", {
        outcome: "safe",
      }),
      { params: Promise.resolve({ id: journeyId }) }
    );
    expect(endRes.status).toBe(200);
    expect((await endRes.json()).status).toBe("COMPLETED_SAFE");

    const revokeRes = await journeyRevokePost(
      makeJsonReq(`http://localhost:3000/api/journeys/${journeyId}/revoke-share`, "POST"),
      { params: Promise.resolve({ id: journeyId }) }
    );
    expect(revokeRes.status).toBe(200);

    // Revoked share link rejected with 410
    cookieJar.clear();
    const afterRevoke = await sharedJourneyGet(
      new NextRequest(`http://localhost:3000/api/shared/journeys/${shareToken}`),
      { params: Promise.resolve({ token: shareToken }) }
    );
    expect(afterRevoke.status).toBe(410);
  });

  it("rolls back signup user creation if session creation fails and returns safe 500 error", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const origTx = prisma.$transaction.bind(prisma);
    vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (fn: (tx: unknown) => Promise<unknown>) => {
      return origTx(async (tx) => {
        const fakeTx = {
          user: tx.user,
          session: {
            create: async () => {
              throw new Prisma.PrismaClientKnownRequestError("The table `public.Session` does not exist", {
                code: "P2021",
                clientVersion: "6.19.3",
              });
            },
          },
        };
        return fn(fakeTx);
      });
    }) as unknown as typeof prisma.$transaction);

    const res = await signupPost(
      makeJsonReq("http://localhost:3000/api/auth/signup", "POST", {
        displayName: "Rollback User",
        email: "rollback@test.local",
        password: "Password123",
      })
    );

    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.message).toBe("Unable to complete sign up right now.");

    const existingUser = await prisma.user.findUnique({ where: { email: "rollback@test.local" } });
    expect(existingUser).toBeNull();
    expect(consoleSpy).toHaveBeenCalled();
    expect(String(consoleSpy.mock.calls[0]?.[0] ?? "")).toContain("P2021");
    consoleSpy.mockRestore();
  });

  it("reports healthy DB and distinguishes missing schema migrations in /api/health", async () => {
    const okRes = await healthGet();
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as { status: string; database: string };
    expect(okBody.status).toBe("ok");
    expect(okBody.database).toBe("connected");

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(prisma.safetyReport, "count").mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("The table `public.SafetyReport` does not exist", {
        code: "P2021",
        clientVersion: "6.19.3",
      })
    );

    const degradedRes = await healthGet();
    expect(degradedRes.status).toBe(503);
    const degradedBody = (await degradedRes.json()) as { status: string; database: string };
    expect(degradedBody).toEqual({ status: "degraded", database: "schema_not_migrated" });
    consoleSpy.mockRestore();
  });
});
