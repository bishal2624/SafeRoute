import { describe, expect, it } from "vitest";
import { ReportCategory, ReportSource, ReportStatus } from "@prisma/client";
import {
  decodePolyline,
  haversineMeters,
  pointToSegmentDistanceMeters,
  segmentizeCoordinates,
} from "@/lib/safety/geometry";
import {
  computeReportWeight,
  evaluateRouteSafety,
  isReportEligible,
  type EvaluableReport,
} from "@/lib/safety/scoring";
import { DEFAULT_SAFETY_MODEL_CONFIG } from "@/lib/safety/weights";

const FIXED_NOW = new Date("2026-11-29T12:00:00.000Z");

function makeReport(overrides: Partial<EvaluableReport> = {}): EvaluableReport {
  return {
    id: "rep-1",
    category: ReportCategory.POOR_LIGHTING,
    severity: 4,
    lat: 18.5205,
    lng: 73.8568,
    occurredAt: new Date(FIXED_NOW.getTime() - 2 * 60 * 60 * 1000),
    expiresAt: null,
    status: ReportStatus.UNVERIFIED,
    source: ReportSource.COMMUNITY,
    isDemo: false,
    confirmationsCount: 0,
    ...overrides,
  };
}

describe("Safety geometry helpers", () => {
  it("computes realistic Haversine distances", () => {
    const a = { lat: 18.515, lng: 73.842 };
    const b = { lat: 18.5285, lng: 73.8742 };
    const dist = haversineMeters(a, b);
    expect(dist).toBeGreaterThan(3400);
    expect(dist).toBeLessThan(4100);
  });

  it("computes point-to-segment distance accurately", () => {
    const start = { lat: 18.52, lng: 73.85 };
    const end = { lat: 18.52, lng: 73.854 };
    // Point ~55m north of midpoint
    const north = { lat: 18.5205, lng: 73.852 };
    const d = pointToSegmentDistanceMeters(north, start, end);
    expect(d).toBeGreaterThan(50);
    expect(d).toBeLessThan(65);
  });

  it("decodes Valhalla polyline6 strings", () => {
    // Known sample encoded with 1e6 precision
    const decoded = decodePolyline("o~xpB_oqaM??", 6);
    expect(decoded.length).toBeGreaterThanOrEqual(2);
    expect(Number.isFinite(decoded[0]!.lat)).toBe(true);
    expect(Number.isFinite(decoded[0]!.lng)).toBe(true);
  });

  it("splits long lines into deterministic <=80m segments", () => {
    const segs = segmentizeCoordinates(
      [
        { lat: 18.52, lng: 73.85 },
        { lat: 18.52, lng: 73.853 }, // ~316m east
      ],
      80
    );
    expect(segs.length).toBeGreaterThanOrEqual(4);
    for (const seg of segs) {
      expect(seg.lengthMeters).toBeLessThanOrEqual(81);
    }
  });
});

describe("Explainable safety scoring engine", () => {
  const sampleRoute = [
    { lat: 18.52, lng: 73.85 },
    { lat: 18.52, lng: 73.853 },
    { lat: 18.52, lng: 73.856 },
  ];

  it("returns Limited information and 0% coverage when all OSM and lighting data are missing", () => {
    const result = evaluateRouteSafety({
      coordinates: sampleRoute,
      reports: [],
      edgeAttributes: [],
      lightingObservations: [],
      departureContext: "nighttime",
      now: FIXED_NOW,
    });

    expect(result.coveragePercent).toBe(0);
    expect(result.infrastructureCoveragePercent).toBe(0);
    expect(result.lightingCoveragePercent).toBe(0);
    expect(result.exposureTier).toBe("LIMITED_INFORMATION");
    expect(result.exposureLabel).toBe("Limited information");
    expect(result.relativeEstimate).toBeNull();
    expect(result.reasons.some((r) => r.code === "NO_NEARBY_REPORTS_CAVEAT")).toBe(true);
    expect(result.reasons.some((r) => r.code === "LIGHTING_DATA_MISSING")).toBe(true);
  });

  it("enforces distance threshold (150m): nearby reports affect score, distant reports do not", () => {
    const nearReport = makeReport({ id: "near", lat: 18.5204, lng: 73.853 }); // ~44m away
    const farReport = makeReport({ id: "far", lat: 18.525, lng: 73.853 }); // ~555m away

    const withNear = evaluateRouteSafety({
      coordinates: sampleRoute,
      reports: [nearReport],
      departureContext: "nighttime",
      now: FIXED_NOW,
    });
    const withFar = evaluateRouteSafety({
      coordinates: sampleRoute,
      reports: [farReport],
      departureContext: "nighttime",
      now: FIXED_NOW,
    });

    expect(withNear.nearbyActiveReportCount).toBe(1);
    expect(withFar.nearbyActiveReportCount).toBe(0);
    expect(withNear.exposureIndex).toBeGreaterThan(withFar.exposureIndex);
  });

  it("excludes resolved, hidden, rejected, and expired reports", () => {
    const ineligible = [
      makeReport({ id: "resolved", lat: 18.5202, lng: 73.853, status: ReportStatus.RESOLVED }),
      makeReport({ id: "hidden", lat: 18.5202, lng: 73.853, status: ReportStatus.HIDDEN }),
      makeReport({ id: "rejected", lat: 18.5202, lng: 73.853, status: ReportStatus.REJECTED }),
      makeReport({
        id: "expired",
        lat: 18.5202,
        lng: 73.853,
        expiresAt: new Date(FIXED_NOW.getTime() - 1000),
      }),
    ];

    for (const r of ineligible) {
      expect(isReportEligible(r, FIXED_NOW, DEFAULT_SAFETY_MODEL_CONFIG.maxReportAgeHours)).toBe(
        false
      );
    }

    const res = evaluateRouteSafety({
      coordinates: sampleRoute,
      reports: ineligible,
      departureContext: "nighttime",
      now: FIXED_NOW,
    });
    expect(res.nearbyActiveReportCount).toBe(0);
  });

  it("applies freshness half-life decay so older reports weigh significantly less", () => {
    const fresh = makeReport({
      id: "fresh",
      occurredAt: new Date(FIXED_NOW.getTime() - 1 * 60 * 60 * 1000),
    });
    const old = makeReport({
      id: "old",
      occurredAt: new Date(FIXED_NOW.getTime() - 21 * 24 * 60 * 60 * 1000),
    });

    const wFresh = computeReportWeight(
      fresh,
      20,
      "nighttime",
      FIXED_NOW,
      DEFAULT_SAFETY_MODEL_CONFIG
    );
    const wOld = computeReportWeight(
      old,
      20,
      "nighttime",
      FIXED_NOW,
      DEFAULT_SAFETY_MODEL_CONFIG
    );
    expect(wFresh).toBeGreaterThan(wOld * 5);
  });

  it("incorporates retrieved OSM lighting and sidewalk evidence", () => {
    const litEval = evaluateRouteSafety({
      coordinates: sampleRoute,
      reports: [],
      edgeAttributes: [
        {
          beginShapeIndex: 0,
          endShapeIndex: 2,
          roadClass: "residential",
          use: "footway",
          sidewalk: "both",
          surface: "paved",
          lengthKm: 0.6,
        },
      ],
      lightingObservations: [
        { lat: 18.52, lng: 73.8515, lit: "yes" },
        { lat: 18.52, lng: 73.8545, lit: "yes" },
      ],
      departureContext: "nighttime",
      now: FIXED_NOW,
    });

    const unlitEval = evaluateRouteSafety({
      coordinates: sampleRoute,
      reports: [],
      edgeAttributes: [
        {
          beginShapeIndex: 0,
          endShapeIndex: 2,
          roadClass: "primary",
          use: "road",
          sidewalk: "none",
          surface: "paved",
          lengthKm: 0.6,
        },
      ],
      lightingObservations: [
        { lat: 18.52, lng: 73.8515, lit: "no" },
        { lat: 18.52, lng: 73.8545, lit: "no" },
      ],
      departureContext: "nighttime",
      now: FIXED_NOW,
    });

    expect(litEval.exposureIndex).toBeLessThan(unlitEval.exposureIndex);
    expect(litEval.exposureTier).toBe("LOWER_EXPOSURE");
    expect(unlitEval.reasons.some((r) => r.code === "UNLIT_SEGMENTS_MAPPED")).toBe(true);
    expect(unlitEval.reasons.some((r) => r.code === "ARTERIAL_MISSING_SIDEWALK")).toBe(true);
  });

  it("performs distance-weighted aggregation across route length", () => {
    // A single localized report on a longer route dilutes less than on a very short route
    const shortRoute = [
      { lat: 18.52, lng: 73.85 },
      { lat: 18.52, lng: 73.8515 }, // ~158m
    ];
    const longRoute = [
      { lat: 18.52, lng: 73.85 },
      { lat: 18.52, lng: 73.865 }, // ~1580m
    ];
    const reportAtStart = makeReport({
      id: "start-rep",
      lat: 18.52,
      lng: 73.8505,
      severity: 5,
    });

    const shortEval = evaluateRouteSafety({
      coordinates: shortRoute,
      reports: [reportAtStart],
      departureContext: "nighttime",
      now: FIXED_NOW,
    });
    const longEval = evaluateRouteSafety({
      coordinates: longRoute,
      reports: [reportAtStart],
      departureContext: "nighttime",
      now: FIXED_NOW,
    });

    expect(shortEval.exposureIndex).toBeGreaterThan(longEval.exposureIndex);
  });

  it("produces strictly deterministic output for identical inputs", () => {
    const input = {
      coordinates: sampleRoute,
      reports: [makeReport({ lat: 18.5202, lng: 73.852 })],
      departureContext: "nighttime" as const,
      now: FIXED_NOW,
    };
    const first = evaluateRouteSafety(input);
    const second = evaluateRouteSafety(input);
    expect(first).toEqual(second);
  });
});
