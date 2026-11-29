import { ReportStatus } from "@prisma/client";
import { getGoogleMapsApiKey } from "@/lib/env";
import { prisma } from "@/lib/db/prisma";
import { boundingBoxFromCoordinates, haversineMeters, type LatLng } from "@/lib/safety/geometry";
import {
  buildRouteTradeOffSummary,
  buildSafestSelectionSummary,
  evaluateRouteSafety,
  SAFEST_SIMILAR_EXPOSURE_THRESHOLD,
  type EvaluableReport,
  type RouteSafetyEvaluation,
  type SafestSelectionSummary,
} from "@/lib/safety/scoring";
import type { DepartureContext } from "@/lib/safety/weights";
import { fetchOverpassLighting } from "@/lib/integrations/osm/overpass";
import { buildDemoSyntheticRoutes } from "./demo-network";
import { fetchGoogleRoutes } from "./google-routes";
import { fetchOsrmFootRoutes } from "./osrm-foot";
import type {
  RawRouteCandidate,
  RoutePreference,
  RoutingFetchResult,
  RoutingProviderId,
  TravelMode,
} from "./types";
import { fetchValhallaRoutes, fetchValhallaTraceAttributes } from "./valhalla";

export type { RoutePreference };

export interface PlannedRouteCandidate extends RawRouteCandidate {
  rank: number;
  tradeOffSummary: string;
  evaluation: RouteSafetyEvaluation;
}

export interface PlanRoutesResponse {
  mode: "live" | "demo";
  travelMode: TravelMode;
  preference: RoutePreference;
  departureContext: DepartureContext;
  providerUsed: RoutingProviderId;
  providerNotice: string | null;
  cached: boolean;
  enrichmentStatus: {
    osmInfrastructure: "ok" | "disabled" | "unavailable" | "synthetic_demo";
    osmLighting: "ok" | "disabled" | "unavailable" | "bbox_too_large" | "synthetic_demo";
  };
  safestRecommendation: SafestSelectionSummary | null;
  routes: PlannedRouteCandidate[];
  nearbyReports: Array<{
    id: string;
    category: string;
    severity: number;
    description: string;
    lat: number;
    lng: number;
    occurredAt: string;
    status: string;
    source: string;
    isDemo: boolean;
    confirmationsCount: number;
  }>;
  disclaimer: string;
}

export interface PlanRoutesInput {
  origin: LatLng;
  destination: LatLng;
  travelMode?: TravelMode;
  departureContext: DepartureContext;
  preference: RoutePreference;
  mode: "live" | "demo";
  includeDemoReports: boolean;
}

export function rankEvaluatedRoutes<
  T extends {
    route: { durationSeconds: number };
    evaluation: RouteSafetyEvaluation;
  },
>(candidates: T[], preference: RoutePreference): T[] {
  if (candidates.length <= 1) return [...candidates];

  const fastestEntry = [...candidates].sort(
    (a, b) => a.route.durationSeconds - b.route.durationSeconds
  )[0]!;

  if (preference === "fastest") {
    return [...candidates].sort(
      (a, b) =>
        a.route.durationSeconds - b.route.durationSeconds ||
        a.evaluation.exposureIndex - b.evaluation.exposureIndex
    );
  }

  if (preference === "lower_exposure") {
    return [...candidates].sort((a, b) => {
      if (a.evaluation.exposureIndex !== b.evaluation.exposureIndex) {
        return a.evaluation.exposureIndex - b.evaluation.exposureIndex;
      }
      return a.route.durationSeconds - b.route.durationSeconds;
    });
  }

  if (preference === "safest") {
    const isLimited = (ev: RouteSafetyEvaluation) =>
      ev.exposureTier === "LIMITED_INFORMATION" ? 1 : 0;

    // Group into contiguous similarity bands so minor exposure differences allow faster travel time.
    const baseSorted = [...candidates].sort(
      (a, b) =>
        a.evaluation.exposureIndex - b.evaluation.exposureIndex ||
        isLimited(a.evaluation) - isLimited(b.evaluation) ||
        a.route.durationSeconds - b.route.durationSeconds ||
        b.evaluation.coveragePercent - a.evaluation.coveragePercent
    );

    const bands: T[][] = [];
    for (const item of baseSorted) {
      const currentBand = bands[bands.length - 1];
      if (
        !currentBand ||
        item.evaluation.exposureIndex - currentBand[0]!.evaluation.exposureIndex >
          SAFEST_SIMILAR_EXPOSURE_THRESHOLD
      ) {
        bands.push([item]);
      } else {
        currentBand.push(item);
      }
    }

    return bands.flatMap((band) =>
      [...band].sort(
        (a, b) =>
          isLimited(a.evaluation) - isLimited(b.evaluation) ||
          a.route.durationSeconds - b.route.durationSeconds ||
          a.evaluation.exposureIndex - b.evaluation.exposureIndex ||
          b.evaluation.coveragePercent - a.evaluation.coveragePercent
      )
    );
  }

  return [...candidates].sort((a, b) => {
    const aCost =
      (a.route.durationSeconds / Math.max(1, fastestEntry.route.durationSeconds)) * 42 +
      a.evaluation.exposureIndex * 0.65;
    const bCost =
      (b.route.durationSeconds / Math.max(1, fastestEntry.route.durationSeconds)) * 42 +
      b.evaluation.exposureIndex * 0.65;
    return aCost - bCost;
  });
}

async function resolveLiveRouting(
  origin: LatLng,
  destination: LatLng,
  travelMode: TravelMode
): Promise<{ result: RoutingFetchResult; notice: string | null }> {
  const configured = process.env.ROUTING_PROVIDER || "auto";
  const hasGoogleKey = Boolean(getGoogleMapsApiKey());
  let notice: string | null = null;

  // 1. Try Google Maps Routes API when explicitly requested or in "auto" mode with a configured key
  if (configured === "google" || (configured === "auto" && hasGoogleKey)) {
    const googleRes = await fetchGoogleRoutes(origin, destination, travelMode);
    if (googleRes.routes.length > 0) {
      return { result: googleRes, notice: null };
    }
    if (
      googleRes.errorCode === "MISSING_API_KEY" ||
      googleRes.errorCode === "AUTH_ERROR" ||
      googleRes.errorCode === "PROVIDER_ERROR" ||
      googleRes.errorCode === "TIMEOUT" ||
      googleRes.errorCode === "RATE_LIMITED"
    ) {
      notice =
        googleRes.errorMessage ||
        "Google Maps Routes API unavailable; using OpenStreetMap Valhalla fallback.";
    } else {
      // NO_ROUTE from Google shouldn't silently substitute an invented straight line
      return { result: googleRes, notice: null };
    }
  }

  // 2. Try OSRM routed-foot ONLY when explicitly preferred AND travelMode === "walk"
  if (configured === "osrm-foot" && travelMode === "walk") {
    const osrmRes = await fetchOsrmFootRoutes(origin, destination);
    if (osrmRes.routes.length > 0) {
      return { result: osrmRes, notice };
    }
    if (osrmRes.errorCode === "PROVIDER_ERROR" || osrmRes.errorCode === "TIMEOUT") {
      const valRes = await fetchValhallaRoutes(origin, destination, travelMode);
      return {
        result: valRes,
        notice: "OSRM routed-foot unavailable; using FOSSGIS Valhalla fallback.",
      };
    }
    return { result: osrmRes, notice };
  }

  // 3. Default open-source router: FOSSGIS Valhalla (supports walk ~5.1 km/h, two_wheeler, drive)
  const valRes = await fetchValhallaRoutes(origin, destination, travelMode);
  if (valRes.routes.length > 0) {
    return { result: valRes, notice };
  }

  // 4. Fallback from Valhalla to OSRM routed-foot strictly for walk mode
  if (
    travelMode === "walk" &&
    (valRes.errorCode === "PROVIDER_ERROR" ||
      valRes.errorCode === "TIMEOUT" ||
      valRes.errorCode === "RATE_LIMITED")
  ) {
    const osrmFallback = await fetchOsrmFootRoutes(origin, destination);
    if (osrmFallback.routes.length > 0) {
      return {
        result: osrmFallback,
        notice:
          notice ??
          "FOSSGIS Valhalla unavailable; using FOSSGIS OSRM routed-foot fallback.",
      };
    }
    return { result: osrmFallback, notice };
  }

  return { result: valRes, notice };
}

export async function planPedestrianRoutes(
  input: PlanRoutesInput
): Promise<
  | { ok: true; data: PlanRoutesResponse }
  | {
      ok: false;
      code:
        | "SAME_POINTS"
        | "TOO_FAR"
        | "NO_ROUTE"
        | "TIMEOUT"
        | "RATE_LIMITED"
        | "PROVIDER_ERROR"
        | "MISSING_API_KEY"
        | "AUTH_ERROR";
      message: string;
    }
> {
  const travelMode: TravelMode = input.travelMode ?? "walk";
  const straightMeters = haversineMeters(input.origin, input.destination);
  if (straightMeters < 20) {
    return {
      ok: false,
      code: "SAME_POINTS",
      message: "Origin and destination are too close (minimum 20 meters apart).",
    };
  }
  const maxStraightMeters = travelMode === "walk" ? 60000 : 250000;
  if (input.mode === "live" && straightMeters > maxStraightMeters) {
    return {
      ok: false,
      code: "TOO_FAR",
      message:
        travelMode === "walk"
          ? "Walking route planning is limited to trips under 60 km straight-line distance to respect public routing limits."
          : "Route planning is limited to trips under 250 km straight-line distance.",
    };
  }

  let routingResult: RoutingFetchResult;
  let providerNotice: string | null = null;
  let demoAttributesMap:
    | Record<
        string,
        {
          edges: Parameters<typeof evaluateRouteSafety>[0]["edgeAttributes"];
          lighting: Parameters<typeof evaluateRouteSafety>[0]["lightingObservations"];
        }
      >
    | undefined;

  if (input.mode === "demo" || process.env.ROUTING_PROVIDER === "demo") {
    const demo = buildDemoSyntheticRoutes(input.origin, input.destination, travelMode);
    routingResult = demo.result;
    demoAttributesMap = demo.syntheticAttributesByRouteId;
  } else {
    const live = await resolveLiveRouting(input.origin, input.destination, travelMode);
    routingResult = live.result;
    providerNotice = live.notice;
  }

  if (routingResult.routes.length === 0) {
    return {
      ok: false,
      code: routingResult.errorCode ?? "PROVIDER_ERROR",
      message:
        routingResult.errorMessage ??
        "Could not compute routes from the configured routing provider.",
    };
  }

  const allCoords = routingResult.routes.flatMap((r) => r.coordinates);
  const bbox = boundingBoxFromCoordinates(allCoords, 0.005);
  const now = new Date();

  const whereIsDemo =
    input.mode === "demo"
      ? { isDemo: true }
      : input.includeDemoReports
        ? {}
        : { isDemo: false };

  const dbReports = bbox
    ? await prisma.safetyReport.findMany({
        where: {
          ...whereIsDemo,
          status: ReportStatus.UNVERIFIED,
          lat: { gte: bbox.minLat, lte: bbox.maxLat },
          lng: { gte: bbox.minLng, lte: bbox.maxLng },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        include: {
          _count: {
            select: { confirmations: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 250,
      })
    : [];

  const evaluableReports: EvaluableReport[] = dbReports.map((r) => ({
    id: r.id,
    category: r.category,
    severity: r.severity,
    lat: r.lat,
    lng: r.lng,
    occurredAt: r.occurredAt,
    expiresAt: r.expiresAt,
    status: r.status,
    source: r.source,
    isDemo: r.isDemo,
    confirmationsCount: r._count.confirmations,
  }));

  let infraStatus: PlanRoutesResponse["enrichmentStatus"]["osmInfrastructure"] =
    routingResult.providerUsed === "demo-synthetic-graph" ? "synthetic_demo" : "unavailable";
  let lightingStatus: PlanRoutesResponse["enrichmentStatus"]["osmLighting"] =
    routingResult.providerUsed === "demo-synthetic-graph" ? "synthetic_demo" : "unavailable";

  const isDemoProvider = routingResult.providerUsed === "demo-synthetic-graph";
  const [overpassRes, traceResults] = isDemoProvider
    ? [
        { observations: [], status: "disabled" as const },
        routingResult.routes.map(() => ({ edges: [], status: "disabled" as const })),
      ]
    : await Promise.all([
        fetchOverpassLighting(allCoords),
        Promise.all(
          routingResult.routes.map((route) =>
            fetchValhallaTraceAttributes(route.coordinates, route.encodedPolyline6, travelMode)
          )
        ),
      ]);

  if (!isDemoProvider) {
    lightingStatus = overpassRes.status;
  }

  const evaluatedCandidates = routingResult.routes.map((route, idx) => {
    if (isDemoProvider && demoAttributesMap) {
      const attrs = demoAttributesMap[route.id];
      const evaluation = evaluateRouteSafety({
        coordinates: route.coordinates,
        reports: evaluableReports,
        edgeAttributes: attrs?.edges ?? [],
        lightingObservations: attrs?.lighting ?? [],
        departureContext: input.departureContext,
        travelMode,
        now,
      });
      return { route, evaluation };
    }

    const traceRes = traceResults[idx]!;
    if (traceRes.status === "ok") {
      infraStatus = "ok";
    } else if (infraStatus !== "ok") {
      infraStatus = traceRes.status;
    }

    const evaluation = evaluateRouteSafety({
      coordinates: route.coordinates,
      reports: evaluableReports,
      edgeAttributes: traceRes.edges,
      lightingObservations: overpassRes.observations,
      departureContext: input.departureContext,
      travelMode,
      now,
    });

    return { route, evaluation };
  });

  const fastestEntry = [...evaluatedCandidates].sort(
    (a, b) => a.route.durationSeconds - b.route.durationSeconds
  )[0]!;

  const sorted = rankEvaluatedRoutes(evaluatedCandidates, input.preference);

  const plannedRoutes: PlannedRouteCandidate[] = sorted.map((entry, idx) => ({
    ...entry.route,
    rank: idx + 1,
    tradeOffSummary: buildRouteTradeOffSummary(
      entry.route.durationSeconds,
      fastestEntry.route.durationSeconds,
      entry.evaluation,
      fastestEntry.evaluation,
      input.preference,
      idx + 1
    ),
    evaluation: entry.evaluation,
  }));

  const safestRecommendation =
    input.preference === "safest" && plannedRoutes[0]
      ? buildSafestSelectionSummary(
          plannedRoutes[0],
          plannedRoutes,
          fastestEntry.route.durationSeconds
        )
      : null;

  const referencedReportIds = new Set(
    plannedRoutes.flatMap((r) => r.evaluation.nearbyReportIds)
  );

  const nearbyReports = dbReports
    .filter((r) => referencedReportIds.has(r.id))
    .map((r) => ({
      id: r.id,
      category: r.category,
      severity: r.severity,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      occurredAt: r.occurredAt.toISOString(),
      status: r.status,
      source: r.source,
      isDemo: r.isDemo,
      confirmationsCount: r._count.confirmations,
    }));

  return {
    ok: true,
    data: {
      mode: input.mode,
      travelMode,
      preference: input.preference,
      departureContext: input.departureContext,
      providerUsed: routingResult.providerUsed,
      providerNotice,
      cached: routingResult.cached,
      enrichmentStatus: {
        osmInfrastructure: infraStatus,
        osmLighting: lightingStatus,
      },
      safestRecommendation,
      routes: plannedRoutes,
      nearbyReports,
      disclaimer:
        "Route estimates combine available community reports and retrieved infrastructure attributes. Absence of reports does not mean absence of risk, and no route can be guaranteed safe.",
    },
  };
}
