import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportCategory, ReportSource, ReportStatus } from "@prisma/client";
import {
  fetchGoogleRoutes,
  parseGoogleDurationSeconds,
} from "@/lib/integrations/routing/google-routes";
import { rankEvaluatedRoutes } from "@/lib/integrations/routing/planner";
import {
  buildSafestSelectionSummary,
  evaluateRouteSafety,
} from "@/lib/safety/scoring";
import { routePlanSchema } from "@/lib/validation/schemas";

describe("Google Maps Routes API v2 adapter", () => {
  const origin = { lat: 18.5177, lng: 73.8415 };
  const destination = { lat: 18.5289, lng: 73.8744 };

  afterEach(() => {
    delete process.env.GOOGLE_MAPS_API_KEY;
    vi.restoreAllMocks();
  });

  it("parses Google duration strings cleanly", () => {
    expect(parseGoogleDurationSeconds("912s")).toBe(912);
    expect(parseGoogleDurationSeconds("1522.4s")).toBe(1522);
    expect(parseGoogleDurationSeconds(undefined)).toBe(0);
  });

  it("returns MISSING_API_KEY gracefully without making network calls when key is absent", async () => {
    delete process.env.GOOGLE_MAPS_API_KEY;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await fetchGoogleRoutes(origin, destination, "two_wheeler");
    expect(res.errorCode).toBe("MISSING_API_KEY");
    expect(res.routes).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("parses WALK and TWO_WHEELER responses accurately and omits routingPreference for WALK", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "AIzaTestFakeKeyOnlyForUnitTest12345";
    const mockFetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          routes: [
            {
              distanceMeters: 5200,
              duration: "900s",
              polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" },
              legs: [
                {
                  steps: [
                    {
                      distanceMeters: 600,
                      staticDuration: "110s",
                      navigationInstruction: { instructions: "Head east via NH 753F" },
                    },
                  ],
                },
              ],
            },
            {
              distanceMeters: 5450,
              duration: "1020s",
              polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const twoWheelerRes = await fetchGoogleRoutes(origin, destination, "two_wheeler");
    expect(twoWheelerRes.providerUsed).toBe("google-routes");
    expect(twoWheelerRes.cached).toBe(false);
    expect(twoWheelerRes.routes).toHaveLength(2);
    expect(twoWheelerRes.routes[0]!.distanceMeters).toBe(5200);
    expect(twoWheelerRes.routes[0]!.durationSeconds).toBe(900);
    expect(twoWheelerRes.routes[0]!.travelMode).toBe("two_wheeler");

    const sentBodyTwoWheeler = JSON.parse(
      String(mockFetch.mock.calls[0]![1]?.body)
    ) as Record<string, unknown>;
    expect(sentBodyTwoWheeler.travelMode).toBe("TWO_WHEELER");
    expect(sentBodyTwoWheeler.routingPreference).toBe("TRAFFIC_AWARE");

    // Verify WALK omits routingPreference per official Google Routes API specification
    await fetchGoogleRoutes(origin, destination, "walk");
    const sentBodyWalk = JSON.parse(
      String(mockFetch.mock.calls[1]![1]?.body)
    ) as Record<string, unknown>;
    expect(sentBodyWalk.travelMode).toBe("WALK");
    expect(sentBodyWalk.routingPreference).toBeUndefined();
  });

  it("never leaks the API key when Google responds with 403", async () => {
    const secret = "AIzaSecretUnitTestKeyShouldNeverAppear";
    process.env.GOOGLE_MAPS_API_KEY = secret;
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Forbidden" } }), { status: 403 })
    );

    const res = await fetchGoogleRoutes(origin, destination, "drive");
    expect(res.errorCode).toBe("AUTH_ERROR");
    expect(res.errorMessage).not.toContain(secret);
  });
});

describe("Safety scoring sidewalk and travelMode fixes", () => {
  const coords = [
    { lat: 18.52, lng: 73.85 },
    { lat: 18.52, lng: 73.854 },
  ];
  const now = new Date("2026-11-29T12:00:00.000Z");

  it("does not count dedicated footways with sidewalk='none' as missing sidewalks", () => {
    const res = evaluateRouteSafety({
      coordinates: coords,
      reports: [],
      edgeAttributes: [
        {
          beginShapeIndex: 0,
          endShapeIndex: 1,
          roadClass: "service_other",
          use: "footway",
          sidewalk: "none",
          surface: "paved",
          lengthKm: 0.4,
        },
      ],
      departureContext: "nighttime",
      travelMode: "walk",
      now,
    });

    expect(res.sidewalkPresentMeters).toBeGreaterThan(350);
    expect(res.noSidewalkMeters).toBe(0);
  });

  it("evaluates reports on two_wheeler routes without emitting missing-sidewalk penalties", () => {
    const res = evaluateRouteSafety({
      coordinates: coords,
      reports: [
        {
          id: "r-road",
          category: ReportCategory.ROAD_HAZARD,
          severity: 4,
          lat: 18.52,
          lng: 73.852,
          occurredAt: new Date(now.getTime() - 3600000),
          expiresAt: null,
          status: ReportStatus.UNVERIFIED,
          source: ReportSource.COMMUNITY,
          isDemo: false,
          confirmationsCount: 1,
        },
      ],
      edgeAttributes: [
        {
          beginShapeIndex: 0,
          endShapeIndex: 1,
          roadClass: "primary",
          use: "road",
          sidewalk: "none",
          surface: "paved",
          lengthKm: 0.4,
        },
      ],
      departureContext: "nighttime",
      travelMode: "two_wheeler",
      now,
    });

    expect(res.nearbyActiveReportCount).toBe(1);
    expect(res.reasons.some((r) => r.code === "ARTERIAL_MISSING_SIDEWALK")).toBe(false);
    expect(res.noSidewalkMeters).toBe(0);
  });
});

describe("Safest route priority ranking and uncertainty handling", () => {
  const coords = [
    { lat: 18.52, lng: 73.85 },
    { lat: 18.52, lng: 73.854 },
  ];
  const now = new Date("2026-11-29T12:00:00.000Z");

  it("prioritizes lowest modeled exposure over shortest/fastest route under safest priority", () => {
    const fastHighExposure = {
      route: { id: "fast-alley", durationSeconds: 600, distanceMeters: 800 },
      evaluation: evaluateRouteSafety({
        coordinates: coords,
        reports: [
          {
            id: "rep-1",
            category: ReportCategory.HARASSMENT,
            severity: 4,
            lat: 18.52,
            lng: 73.852,
            occurredAt: new Date(now.getTime() - 3600000),
            expiresAt: null,
            status: ReportStatus.UNVERIFIED,
            source: ReportSource.COMMUNITY,
            isDemo: false,
            confirmationsCount: 2,
          },
        ],
        edgeAttributes: [
          {
            beginShapeIndex: 0,
            endShapeIndex: 1,
            roadClass: "service_other",
            use: "alley",
            sidewalk: "none",
            surface: "unpaved",
            lengthKm: 0.4,
          },
        ],
        lightingObservations: [{ lat: 18.52, lng: 73.852, lit: "no" }],
        departureContext: "nighttime",
        now,
      }),
    };

    const longerSafest = {
      route: { id: "safe-promenade", durationSeconds: 900, distanceMeters: 1200 },
      evaluation: evaluateRouteSafety({
        coordinates: coords,
        reports: [],
        edgeAttributes: [
          {
            beginShapeIndex: 0,
            endShapeIndex: 1,
            roadClass: "residential",
            use: "footway",
            sidewalk: "both",
            surface: "paved",
            lengthKm: 0.4,
          },
        ],
        lightingObservations: [{ lat: 18.52, lng: 73.852, lit: "yes" }],
        departureContext: "nighttime",
        now,
      }),
    };

    const safestOrder = rankEvaluatedRoutes([fastHighExposure, longerSafest], "safest");
    expect(safestOrder[0]!.route.id).toBe("safe-promenade");

    const fastestOrder = rankEvaluatedRoutes([fastHighExposure, longerSafest], "fastest");
    expect(fastestOrder[0]!.route.id).toBe("fast-alley");

    expect(
      routePlanSchema.parse({
        origin: { lat: 18.52, lng: 73.85 },
        destination: { lat: 18.525, lng: 73.86 },
        preference: "safest",
      }).preference
    ).toBe("safest");
  });

  it("uses travel time as secondary tie-breaker when routes have similar exposure", () => {
    const slowBase = evaluateRouteSafety({
      coordinates: coords,
      reports: [],
      edgeAttributes: [
        {
          beginShapeIndex: 0,
          endShapeIndex: 1,
          roadClass: "residential",
          use: "footway",
          sidewalk: "both",
          surface: "paved",
          lengthKm: 0.4,
        },
      ],
      lightingObservations: [{ lat: 18.52, lng: 73.852, lit: "yes" }],
      departureContext: "nighttime",
      now,
    });

    const slowSlightlyLower = {
      route: { id: "slow-10", durationSeconds: 1800, distanceMeters: 1500 },
      evaluation: { ...slowBase, exposureIndex: 15 },
    };
    const fastSimilar = {
      route: { id: "fast-16", durationSeconds: 1100, distanceMeters: 950 },
      evaluation: { ...slowBase, exposureIndex: 16 },
    };
    const clearlyWorse = {
      route: { id: "worse-25", durationSeconds: 900, distanceMeters: 800 },
      evaluation: { ...slowBase, exposureIndex: 25 },
    };

    const ranked = rankEvaluatedRoutes(
      [clearlyWorse, slowSlightlyLower, fastSimilar],
      "safest"
    );
    expect(ranked[0]!.route.id).toBe("fast-16");
    expect(ranked[1]!.route.id).toBe("slow-10");
    expect(ranked[2]!.route.id).toBe("worse-25");

    // Existing lower_exposure mode keeps exact raw exposure ordering (15 before 16)
    const lowerExpRanked = rankEvaluatedRoutes(
      [clearlyWorse, slowSlightlyLower, fastSimilar],
      "lower_exposure"
    );
    expect(lowerExpRanked[0]!.route.id).toBe("slow-10");
  });

  it("communicates uncertainty honestly when safety data coverage is insufficient", () => {
    const unmappedRoute = evaluateRouteSafety({
      coordinates: coords,
      reports: [],
      edgeAttributes: [],
      lightingObservations: [],
      departureContext: "nighttime",
      now,
    });
    expect(unmappedRoute.exposureTier).toBe("LIMITED_INFORMATION");

    const summary = buildSafestSelectionSummary(
      {
        id: "unmapped-1",
        durationSeconds: 1200,
        distanceMeters: 1000,
        evaluation: unmappedRoute,
      },
      [
        {
          id: "unmapped-1",
          durationSeconds: 1200,
          distanceMeters: 1000,
          evaluation: unmappedRoute,
        },
      ],
      1200
    );

    expect(summary.label).toBe("Safest available option");
    expect(summary.hasInsufficientData).toBe(true);
    expect(summary.hasIncompleteData).toBe(true);
    expect(summary.uncertaintyDisclosure).toContain("Insufficient safety data");
    expect(summary.uncertaintyDisclosure).toContain("does NOT mean this route is verified safe");

    // In a similar-exposure band, an evidenced corridor outranks a LIMITED_INFORMATION corridor
    const evidencedRoute = {
      route: { id: "evidenced", durationSeconds: 1300, distanceMeters: 1100 },
      evaluation: {
        ...unmappedRoute,
        exposureIndex: unmappedRoute.exposureIndex + 1,
        exposureTier: "MODERATE_EXPOSURE" as const,
        coveragePercent: 80,
      },
    };
    const unmappedCandidate = {
      route: { id: "unmapped", durationSeconds: 1000, distanceMeters: 900 },
      evaluation: unmappedRoute,
    };

    const ranked = rankEvaluatedRoutes([unmappedCandidate, evidencedRoute], "safest");
    expect(ranked[0]!.route.id).toBe("evidenced");
  });
});
