import { ReportCategory, ReportSource, ReportStatus } from "@prisma/client";
import type { RoutePreference, TravelMode } from "@/lib/integrations/routing/types";
import {
  LatLng,
  pointToSegmentDistanceMeters,
  segmentizeCoordinates,
} from "./geometry";
import {
  DEFAULT_SAFETY_MODEL_CONFIG,
  DepartureContext,
  REPORT_CATEGORY_LABELS,
  SafetyModelConfig,
} from "./weights";

export interface EvaluableReport {
  id: string;
  category: ReportCategory;
  severity: number;
  lat: number;
  lng: number;
  occurredAt: Date;
  expiresAt: Date | null;
  status: ReportStatus;
  source: ReportSource;
  isDemo: boolean;
  confirmationsCount: number;
}

export interface RouteEdgeAttribute {
  beginShapeIndex: number;
  endShapeIndex: number;
  roadClass: string | null;
  use: string | null;
  sidewalk: string | null;
  surface: string | null;
  lengthKm: number;
  names?: string[];
}

export interface LightingObservation {
  lat: number;
  lng: number;
  lit: "yes" | "no" | "unknown";
}

export type ExposureTier =
  | "LOWER_EXPOSURE"
  | "MODERATE_EXPOSURE"
  | "ELEVATED_EXPOSURE"
  | "LIMITED_INFORMATION";

export type ReasonSeverity = "info" | "caution" | "warning";

export interface SafetyReason {
  code: string;
  severity: ReasonSeverity;
  message: string;
}

export interface EvaluatedSegment {
  index: number;
  start: LatLng;
  end: LatLng;
  lengthMeters: number;
  exposureIndex: number;
  hasInfrastructureData: boolean;
  lightingStatus: "yes" | "no" | "unknown";
  sidewalkStatus: string;
  roadClass: string;
  nearbyReportIds: string[];
  factorNotes: string[];
}

export interface RouteSafetyEvaluation {
  /** 0 (lowest modeled exposure) to 100 (highest modeled exposure). Heuristic estimate only. */
  exposureIndex: number;
  /** Relative inverted estimate (100 - exposureIndex), null when coverage is insufficient. */
  relativeEstimate: number | null;
  exposureTier: ExposureTier;
  exposureLabel: string;
  /** 0 to 100% share of route length backed by infrastructure + lighting observations. */
  coveragePercent: number;
  infrastructureCoveragePercent: number;
  lightingCoveragePercent: number;
  coverageLabel: "Good coverage" | "Partial coverage" | "Limited information";
  nearbyActiveReportCount: number;
  nearbyReportIds: string[];
  litConfirmedMeters: number;
  unlitConfirmedMeters: number;
  unknownLightingMeters: number;
  sidewalkPresentMeters: number;
  noSidewalkMeters: number;
  reasons: SafetyReason[];
  segments: EvaluatedSegment[];
  disclaimer: string;
}

const EXPOSURE_TIER_LABELS: Record<ExposureTier, string> = {
  LOWER_EXPOSURE: "Lower modeled exposure",
  MODERATE_EXPOSURE: "Moderate modeled exposure",
  ELEVATED_EXPOSURE: "Elevated modeled exposure",
  LIMITED_INFORMATION: "Limited information",
};

export function isReportEligible(report: EvaluableReport, now: Date, maxAgeHours: number): boolean {
  if (report.status !== ReportStatus.UNVERIFIED) {
    return false;
  }
  if (report.expiresAt && report.expiresAt.getTime() <= now.getTime()) {
    return false;
  }
  const ageHours = Math.max(0, (now.getTime() - report.occurredAt.getTime()) / (1000 * 60 * 60));
  return ageHours <= maxAgeHours;
}

export function computeReportWeight(
  report: EvaluableReport,
  distanceMeters: number,
  departureContext: DepartureContext,
  now: Date,
  config: SafetyModelConfig
): number {
  const radius = config.reportInfluenceRadiusMeters;
  if (distanceMeters > radius) return 0;

  const ageHours = Math.max(0, (now.getTime() - report.occurredAt.getTime()) / (1000 * 60 * 60));
  const halfLife = config.categoryHalfLifeHours[report.category] ?? 120;
  const freshnessFactor = Math.pow(0.5, ageHours / halfLife);
  const distanceFactor = 1 - (distanceMeters / radius) * 0.7;
  const severityFactor = Math.max(1, Math.min(5, report.severity)) / 3;
  const categoryFactor = config.categoryWeight[report.category] ?? 1.0;
  const contextFactor =
    departureContext === "nighttime" ? config.nightMultiplierByCategory[report.category] ?? 1.2 : 1.0;
  const boundedConfirmations = Math.min(config.maxConfirmationCount, Math.max(0, report.confirmationsCount));
  const confirmationFactor = 1 + boundedConfirmations * config.confirmationStepBoost;

  return 18 * freshnessFactor * distanceFactor * severityFactor * categoryFactor * contextFactor * confirmationFactor;
}

function mapSegmentToEdgeAttribute(
  startFraction: number,
  endFraction: number,
  totalCoordinateCount: number,
  edges: RouteEdgeAttribute[]
): RouteEdgeAttribute | null {
  if (edges.length === 0 || totalCoordinateCount < 2) return null;
  const midFraction = (startFraction + endFraction) / 2;
  const approxShapeIndex = Math.round(midFraction * (totalCoordinateCount - 1));

  for (const edge of edges) {
    if (approxShapeIndex >= edge.beginShapeIndex && approxShapeIndex <= edge.endShapeIndex) {
      return edge;
    }
  }
  return null;
}

function findNearestLightingObservation(
  midpoint: LatLng,
  observations: LightingObservation[],
  maxDistMeters = 60
): "yes" | "no" | "unknown" {
  if (observations.length === 0) return "unknown";
  let bestDist = Infinity;
  let bestStatus: "yes" | "no" | "unknown" = "unknown";

  for (const obs of observations) {
    const d = pointToSegmentDistanceMeters(midpoint, obs, obs);
    if (d <= maxDistMeters && d < bestDist) {
      bestDist = d;
      bestStatus = obs.lit;
    }
  }
  return bestStatus;
}

export interface EvaluateRouteSafetyInput {
  coordinates: LatLng[];
  reports: EvaluableReport[];
  edgeAttributes?: RouteEdgeAttribute[];
  lightingObservations?: LightingObservation[];
  departureContext: DepartureContext;
  travelMode?: TravelMode;
  now?: Date;
  config?: SafetyModelConfig;
}

export function evaluateRouteSafety(input: EvaluateRouteSafetyInput): RouteSafetyEvaluation {
  const config = input.config ?? DEFAULT_SAFETY_MODEL_CONFIG;
  const now = input.now ?? new Date();
  const edges = input.edgeAttributes ?? [];
  const lightingObservations = input.lightingObservations ?? [];
  const travelMode = input.travelMode ?? "walk";

  const segments = segmentizeCoordinates(input.coordinates, 80);
  const eligibleReports = input.reports.filter((r) =>
    isReportEligible(r, now, config.maxReportAgeHours)
  );

  if (segments.length === 0) {
    return {
      exposureIndex: 50,
      relativeEstimate: null,
      exposureTier: "LIMITED_INFORMATION",
      exposureLabel: EXPOSURE_TIER_LABELS.LIMITED_INFORMATION,
      coveragePercent: 0,
      infrastructureCoveragePercent: 0,
      lightingCoveragePercent: 0,
      coverageLabel: "Limited information",
      nearbyActiveReportCount: 0,
      nearbyReportIds: [],
      litConfirmedMeters: 0,
      unlitConfirmedMeters: 0,
      unknownLightingMeters: 0,
      sidewalkPresentMeters: 0,
      noSidewalkMeters: 0,
      reasons: [
        {
          code: "EMPTY_ROUTE_GEOMETRY",
          severity: "warning",
          message: "Insufficient route geometry to evaluate local segment context.",
        },
      ],
      segments: [],
      disclaimer:
        "Safety estimates are heuristic decision-support indicators only. No route can be guaranteed safe.",
    };
  }

  let totalMeters = 0;
  let weightedExposureSum = 0;
  let infraKnownMeters = 0;
  let lightingKnownMeters = 0;
  let litConfirmedMeters = 0;
  let unlitConfirmedMeters = 0;
  let unknownLightingMeters = 0;
  let sidewalkPresentMeters = 0;
  let noSidewalkMeters = 0;

  const matchedReportIds = new Set<string>();
  const matchedCategoryCounts = new Map<ReportCategory, number>();
  let totalConfirmationsOnMatched = 0;
  let pedestrianFriendlyMeters = 0;
  let arterialWithoutSidewalkMeters = 0;

  const evaluatedSegments: EvaluatedSegment[] = segments.map((seg) => {
    totalMeters += seg.lengthMeters;
    const factorNotes: string[] = [];

    const edge = mapSegmentToEdgeAttribute(
      seg.startFraction,
      seg.endFraction,
      input.coordinates.length,
      edges
    );

    const hasInfrastructureData = edge !== null;
    let baseExposure = hasInfrastructureData
      ? config.baselineKnownSegmentExposure
      : config.unknownDataSegmentExposure;

    let sidewalkStatus = "unknown";
    let roadClass = "unknown";

    if (edge) {
      infraKnownMeters += seg.lengthMeters;
      roadClass = edge.roadClass ?? "unknown";

      const isPedestrianWay =
        edge.use === "footway" ||
        edge.use === "sidewalk" ||
        edge.use === "pedestrian" ||
        edge.use === "pedestrian_crossing";

      if (isPedestrianWay) {
        sidewalkStatus = `dedicated (${edge.use})`;
        sidewalkPresentMeters += seg.lengthMeters;
        pedestrianFriendlyMeters += seg.lengthMeters;
        if (travelMode === "walk") {
          baseExposure -= 4;
        }
        factorNotes.push(`OSM edge use: ${edge.use}`);
      } else {
        sidewalkStatus = edge.sidewalk ?? "unknown";
        if (edge.sidewalk === "both" || edge.sidewalk === "left" || edge.sidewalk === "right") {
          sidewalkPresentMeters += seg.lengthMeters;
          if (travelMode === "walk") {
            baseExposure -= 3;
          }
          factorNotes.push(`Sidewalk mapped (${edge.sidewalk})`);
        } else if (edge.sidewalk === "none" && travelMode === "walk") {
          noSidewalkMeters += seg.lengthMeters;
          if (
            edge.roadClass === "primary" ||
            edge.roadClass === "secondary" ||
            edge.roadClass === "trunk"
          ) {
            arterialWithoutSidewalkMeters += seg.lengthMeters;
            baseExposure += input.departureContext === "nighttime" ? 14 : 9;
            factorNotes.push(`${edge.roadClass} road without mapped sidewalk`);
          } else {
            baseExposure += 4;
          }
        }
      }

      if (edge.use === "alley" || edge.use === "track") {
        baseExposure += input.departureContext === "nighttime" ? 12 : 5;
        factorNotes.push(`Lower-visibility ${edge.use} segment`);
      }
    } else {
      factorNotes.push("No OSM street attributes retrieved for this segment");
    }

    const lightingStatus = findNearestLightingObservation(seg.midpoint, lightingObservations);
    if (lightingStatus === "yes") {
      lightingKnownMeters += seg.lengthMeters;
      litConfirmedMeters += seg.lengthMeters;
      baseExposure -= input.departureContext === "nighttime" ? 4 : 1;
      factorNotes.push("OSM lit=yes");
    } else if (lightingStatus === "no") {
      lightingKnownMeters += seg.lengthMeters;
      unlitConfirmedMeters += seg.lengthMeters;
      baseExposure += input.departureContext === "nighttime" ? 18 : 4;
      factorNotes.push("OSM lit=no");
    } else {
      unknownLightingMeters += seg.lengthMeters;
      if (input.departureContext === "nighttime") {
        baseExposure += 7;
      }
    }

    let rawReportPenaltySum = 0;
    const nearbyIds: string[] = [];

    for (const report of eligibleReports) {
      const dist = pointToSegmentDistanceMeters(
        { lat: report.lat, lng: report.lng },
        seg.start,
        seg.end
      );
      if (dist <= config.reportInfluenceRadiusMeters) {
        const w = computeReportWeight(report, dist, input.departureContext, now, config);
        if (w > 0) {
          rawReportPenaltySum += w;
          nearbyIds.push(report.id);
          if (!matchedReportIds.has(report.id)) {
            matchedReportIds.add(report.id);
            matchedCategoryCounts.set(
              report.category,
              (matchedCategoryCounts.get(report.category) ?? 0) + 1
            );
            totalConfirmationsOnMatched += report.confirmationsCount;
          }
          factorNotes.push(
            `${REPORT_CATEGORY_LABELS[report.category]} (${Math.round(dist)}m away, unverified)`
          );
        }
      }
    }

    const boundedReportPenalty =
      rawReportPenaltySum > 0 ? 58 * (1 - Math.exp(-rawReportPenaltySum / 32)) : 0;

    const segmentExposure = Math.max(
      0,
      Math.min(100, Number((baseExposure + boundedReportPenalty).toFixed(2)))
    );

    weightedExposureSum += segmentExposure * seg.lengthMeters;

    return {
      index: seg.index,
      start: seg.start,
      end: seg.end,
      lengthMeters: seg.lengthMeters,
      exposureIndex: segmentExposure,
      hasInfrastructureData,
      lightingStatus,
      sidewalkStatus,
      roadClass,
      nearbyReportIds: nearbyIds,
      factorNotes,
    };
  });

  const exposureIndex = Math.max(
    0,
    Math.min(100, Math.round(weightedExposureSum / Math.max(1, totalMeters)))
  );

  const infrastructureCoveragePercent = Math.round(
    (infraKnownMeters / Math.max(1, totalMeters)) * 100
  );
  const lightingCoveragePercent = Math.round(
    (lightingKnownMeters / Math.max(1, totalMeters)) * 100
  );
  const coveragePercent = Math.round(
    0.65 * infrastructureCoveragePercent + 0.35 * lightingCoveragePercent
  );

  let coverageLabel: "Good coverage" | "Partial coverage" | "Limited information" =
    "Limited information";
  if (coveragePercent >= 65) {
    coverageLabel = "Good coverage";
  } else if (coveragePercent >= config.minCoverageThresholdPercent) {
    coverageLabel = "Partial coverage";
  }

  let exposureTier: ExposureTier;
  if (coveragePercent < config.minCoverageThresholdPercent && matchedReportIds.size === 0) {
    exposureTier = "LIMITED_INFORMATION";
  } else if (exposureIndex <= 28) {
    exposureTier = "LOWER_EXPOSURE";
  } else if (exposureIndex <= 52) {
    exposureTier = "MODERATE_EXPOSURE";
  } else {
    exposureTier = "ELEVATED_EXPOSURE";
  }

  const relativeEstimate =
    exposureTier === "LIMITED_INFORMATION" ? null : Math.max(0, Math.min(100, 100 - exposureIndex));

  const reasons: SafetyReason[] = [];

  if (matchedReportIds.size > 0) {
    const categorySummary = Array.from(matchedCategoryCounts.entries())
      .map(([cat, count]) => `${count} ${REPORT_CATEGORY_LABELS[cat].toLowerCase()}`)
      .join(", ");
    reasons.push({
      code: "NEARBY_COMMUNITY_REPORTS",
      severity: exposureIndex > 52 ? "warning" : "caution",
      message: `${matchedReportIds.size} active unverified report(s) within ${config.reportInfluenceRadiusMeters}m (${categorySummary}; ${totalConfirmationsOnMatched} peer confirmation(s)).`,
    });
  } else {
    reasons.push({
      code: "NO_NEARBY_REPORTS_CAVEAT",
      severity: "info",
      message:
        "No active community reports within 150m; absence of reports does not mean absence of risk.",
    });
  }

  if (lightingCoveragePercent < 20) {
    reasons.push({
      code: "LIGHTING_DATA_MISSING",
      severity: input.departureContext === "nighttime" ? "caution" : "info",
      message:
        input.departureContext === "nighttime"
          ? `Street lighting tags missing for ${100 - lightingCoveragePercent}% of route; nighttime lighting conditions are largely unknown.`
          : `Street lighting metadata is sparse (${lightingCoveragePercent}% mapped).`,
    });
  } else if (unlitConfirmedMeters > 0) {
    reasons.push({
      code: "UNLIT_SEGMENTS_MAPPED",
      severity: input.departureContext === "nighttime" ? "warning" : "info",
      message: `${Math.round(unlitConfirmedMeters)}m marked unlit (lit=no) in OpenStreetMap.`,
    });
  }

  if (travelMode === "walk" && arterialWithoutSidewalkMeters > 80) {
    reasons.push({
      code: "ARTERIAL_MISSING_SIDEWALK",
      severity: "caution",
      message: `${Math.round(arterialWithoutSidewalkMeters)}m follows primary/secondary roads without mapped sidewalks.`,
    });
  }

  if (travelMode === "walk" && pedestrianFriendlyMeters > 100) {
    reasons.push({
      code: "PEDESTRIAN_INFRASTRUCTURE_PRESENT",
      severity: "info",
      message: `${Math.round(pedestrianFriendlyMeters)}m uses mapped footways, sidewalks, or pedestrian crossings.`,
    });
  }

  if (infrastructureCoveragePercent < 30) {
    reasons.push({
      code: "LIMITED_INFRASTRUCTURE_COVERAGE",
      severity: "caution",
      message: `Only ${infrastructureCoveragePercent}% of route length has mapped OSM edge infrastructure.`,
    });
  }

  return {
    exposureIndex,
    relativeEstimate,
    exposureTier,
    exposureLabel: EXPOSURE_TIER_LABELS[exposureTier],
    coveragePercent,
    infrastructureCoveragePercent,
    lightingCoveragePercent,
    coverageLabel,
    nearbyActiveReportCount: matchedReportIds.size,
    nearbyReportIds: Array.from(matchedReportIds),
    litConfirmedMeters: Math.round(litConfirmedMeters),
    unlitConfirmedMeters: Math.round(unlitConfirmedMeters),
    unknownLightingMeters: Math.round(unknownLightingMeters),
    sidewalkPresentMeters: Math.round(sidewalkPresentMeters),
    noSidewalkMeters: Math.round(noSidewalkMeters),
    reasons,
    segments: evaluatedSegments,
    disclaimer:
      "Relative heuristic estimate based on community reports and available OSM attributes. Not a crime prediction or safety guarantee.",
  };
}

export const SAFEST_SIMILAR_EXPOSURE_THRESHOLD = 2;

export interface SafestSelectionSummary {
  recommendedRouteId: string;
  label: string;
  reason: string;
  hasInsufficientData: boolean;
  hasIncompleteData: boolean;
  uncertaintyDisclosure: string | null;
}

export function buildRouteTradeOffSummary(
  routeDurationSeconds: number,
  baselineFastestDurationSeconds: number,
  evaluation: RouteSafetyEvaluation,
  fastestEvaluation: RouteSafetyEvaluation,
  preference: RoutePreference = "balanced",
  rank = 0
): string {
  const deltaMin = Math.round((routeDurationSeconds - baselineFastestDurationSeconds) / 60);
  const reportDiff = fastestEvaluation.nearbyActiveReportCount - evaluation.nearbyActiveReportCount;

  if (evaluation.exposureTier === "LIMITED_INFORMATION") {
    if (preference === "safest" && rank === 1) {
      return `Lowest modeled exposure (${evaluation.exposureIndex}/100), but data coverage is limited (${evaluation.coveragePercent}%); verify street conditions.`;
    }
    return "Limited data coverage along this corridor; verify street conditions carefully.";
  }

  if (preference === "safest" && rank === 1) {
    const parts: string[] = [
      `Safest available option: lowest modeled exposure (${evaluation.exposureIndex}/100`,
      `${evaluation.coveragePercent}% data coverage`,
    ];
    const base = `${parts.join(", ")})`;
    if (deltaMin <= 0) {
      return `${base}; matches fastest candidate with ${evaluation.nearbyActiveReportCount} nearby active report(s).`;
    }
    if (reportDiff > 0) {
      return `${base}; +${deltaMin} min vs fastest with ${reportDiff} fewer nearby unverified report(s).`;
    }
    return `${base}; +${deltaMin} min vs fastest based on mapped street & lighting context.`;
  }

  if (deltaMin <= 0) {
    if (evaluation.nearbyActiveReportCount === 0) {
      return `Fastest candidate (${evaluation.coverageLabel.toLowerCase()}; no nearby active reports).`;
    }
    return `Fastest candidate; passes near ${evaluation.nearbyActiveReportCount} active unverified report(s).`;
  }

  if (reportDiff > 0) {
    return `${deltaMin} min longer than fastest; ${reportDiff} fewer nearby unverified report(s).`;
  }
  if (evaluation.exposureIndex < fastestEvaluation.exposureIndex) {
    return `${deltaMin} min longer than fastest; lower modeled exposure on mapped segments.`;
  }
  return `${deltaMin} min longer than fastest; ${evaluation.coverageLabel.toLowerCase()}.`;
}

export function buildSafestSelectionSummary(
  recommended: {
    id: string;
    durationSeconds: number;
    distanceMeters: number;
    evaluation: RouteSafetyEvaluation;
  },
  alternatives: Array<{
    id: string;
    durationSeconds: number;
    distanceMeters: number;
    evaluation: RouteSafetyEvaluation;
  }>,
  fastestDurationSeconds: number
): SafestSelectionSummary {
  const ev = recommended.evaluation;
  const hasInsufficientData =
    ev.exposureTier === "LIMITED_INFORMATION" ||
    ev.coveragePercent < DEFAULT_SAFETY_MODEL_CONFIG.minCoverageThresholdPercent;
  const hasIncompleteData =
    hasInsufficientData ||
    ev.coveragePercent < 65 ||
    ev.infrastructureCoveragePercent < 50 ||
    ev.lightingCoveragePercent < 50;

  const deltaFromFastestMin = Math.max(
    0,
    Math.round((recommended.durationSeconds - fastestDurationSeconds) / 60)
  );

  const others = alternatives.filter((alt) => alt.id !== recommended.id);
  const similarExposurePeers = others.filter(
    (alt) =>
      Math.abs(alt.evaluation.exposureIndex - ev.exposureIndex) <= SAFEST_SIMILAR_EXPOSURE_THRESHOLD
  );
  const higherExposurePeers = others.filter(
    (alt) => alt.evaluation.exposureIndex > ev.exposureIndex + SAFEST_SIMILAR_EXPOSURE_THRESHOLD
  );

  const reasonParts: string[] = [];
  if (hasInsufficientData) {
    reasonParts.push(
      `Selected as the lowest modeled exposure available (${ev.exposureIndex}/100), but overall safety data coverage is only ${ev.coveragePercent}% (${ev.infrastructureCoveragePercent}% street attributes, ${ev.lightingCoveragePercent}% lighting).`
    );
  } else {
    const scoreDesc =
      higherExposurePeers.length > 0
        ? `Lowest modeled exposure at ${ev.exposureIndex}/100 (alternatives range up to ${Math.max(
            ...higherExposurePeers.map((p) => p.evaluation.exposureIndex)
          )}/100)`
        : `Lowest modeled exposure at ${ev.exposureIndex}/100`;
    reasonParts.push(scoreDesc);

    const factors: string[] = [];
    if (ev.nearbyActiveReportCount === 0) {
      factors.push("no nearby active community reports");
    } else {
      factors.push(`${ev.nearbyActiveReportCount} nearby unverified report(s)`);
    }
    if (ev.sidewalkPresentMeters > 0) {
      factors.push(`${ev.sidewalkPresentMeters}m mapped sidewalks/footways`);
    }
    if (ev.litConfirmedMeters > 0) {
      factors.push(`${ev.litConfirmedMeters}m lit=yes`);
    }
    if (factors.length > 0) {
      reasonParts.push(`informed by ${factors.join(", ")}.`);
    }
  }

  if (similarExposurePeers.length > 0) {
    reasonParts.push(
      `Travel time broke the tie among ${similarExposurePeers.length + 1} routes with similar modeled exposure.`
    );
  } else if (deltaFromFastestMin > 0) {
    reasonParts.push(`Adds ~${deltaFromFastestMin} min compared to the fastest alternative.`);
  }

  let uncertaintyDisclosure: string | null = null;
  if (hasInsufficientData) {
    uncertaintyDisclosure = `Insufficient safety data (${ev.coveragePercent}% combined coverage; infra ${ev.infrastructureCoveragePercent}%, lighting ${ev.lightingCoveragePercent}%). Absence of reports or mapped tags does NOT mean this route is verified safe.`;
  } else if (hasIncompleteData) {
    uncertaintyDisclosure = `Incomplete coverage notice: street attributes cover ${ev.infrastructureCoveragePercent}% and mapped lighting covers ${ev.lightingCoveragePercent}% of this corridor. Lowest modeled exposure is a relative heuristic, not a guarantee of safety.`;
  }

  return {
    recommendedRouteId: recommended.id,
    label: "Safest available option",
    reason: reasonParts.join(" "),
    hasInsufficientData,
    hasIncompleteData,
    uncertaintyDisclosure,
  };
}
