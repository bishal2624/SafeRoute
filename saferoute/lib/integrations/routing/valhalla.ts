import { z } from "zod";
import { decodePolyline, type LatLng } from "@/lib/safety/geometry";
import type { RouteEdgeAttribute } from "@/lib/safety/scoring";
import { buildCacheKey, getCachedResponse, setCachedResponse } from "@/lib/integrations/cache";
import type {
  RawRouteCandidate,
  RoutingFetchResult,
  RouteStep,
  TravelMode,
} from "./types";

const valhallaTripSchema = z.object({
  summary: z.object({
    length: z.number(), // km when units=kilometers
    time: z.number(), // seconds
  }),
  legs: z.array(
    z.object({
      shape: z.string(),
      maneuvers: z
        .array(
          z.object({
            instruction: z.string(),
            length: z.number(),
            time: z.number(),
            street_names: z.array(z.string()).optional(),
          })
        )
        .optional(),
    })
  ),
});

const valhallaRouteResponseSchema = z.object({
  trip: valhallaTripSchema,
  alternates: z
    .array(
      z.object({
        trip: valhallaTripSchema,
      })
    )
    .optional(),
});

const valhallaTraceResponseSchema = z.object({
  edges: z
    .array(
      z.object({
        begin_shape_index: z.number(),
        end_shape_index: z.number(),
        road_class: z.string().optional(),
        use: z.string().optional(),
        sidewalk: z.string().optional(),
        surface: z.string().optional(),
        length: z.number().optional(),
        names: z.array(z.string()).optional(),
      })
    )
    .optional(),
});

function mapTravelModeToValhallaCosting(mode: TravelMode): {
  costing: "pedestrian" | "motorcycle" | "auto";
  costingOptions?: Record<string, unknown>;
  label: string;
} {
  switch (mode) {
    case "two_wheeler":
      return {
        costing: "motorcycle",
        label: "FOSSGIS Valhalla Motorcycle Graph (OpenStreetMap)",
      };
    case "drive":
      return {
        costing: "auto",
        label: "FOSSGIS Valhalla Auto Graph (OpenStreetMap)",
      };
    case "walk":
    default:
      return {
        costing: "pedestrian",
        costingOptions: {
          pedestrian: {
            walking_speed: 5.1,
            walkway_factor: 0.9,
            sidewalk_factor: 0.9,
          },
        },
        label: "FOSSGIS Valhalla Pedestrian Graph (OpenStreetMap, ~5.1 km/h)",
      };
  }
}

function parseValhallaTrip(
  trip: z.infer<typeof valhallaTripSchema>,
  idx: number,
  travelMode: TravelMode,
  geometrySourceLabel: string
): RawRouteCandidate | null {
  const leg = trip.legs[0];
  if (!leg || !leg.shape) return null;
  const coordinates = decodePolyline(leg.shape, 6);
  if (coordinates.length < 2) return null;

  const steps: RouteStep[] = (leg.maneuvers ?? []).map((m) => ({
    instruction: m.instruction,
    streetName: m.street_names?.[0] ?? null,
    distanceMeters: Math.round(m.length * 1000),
    durationSeconds: Math.round(m.time),
  }));

  return {
    id: `valhalla-${travelMode}-${idx + 1}`,
    provider: "valhalla",
    travelMode,
    isDemo: false,
    distanceMeters: Math.round(trip.summary.length * 1000),
    durationSeconds: Math.round(trip.summary.time),
    coordinates,
    encodedPolyline6: leg.shape,
    steps,
    geometrySourceLabel,
    attribution: "Routing via FOSSGIS Valhalla · Map data © OpenStreetMap contributors",
  };
}

export async function fetchValhallaRoutes(
  origin: LatLng,
  destination: LatLng,
  travelMode: TravelMode = "walk"
): Promise<RoutingFetchResult> {
  const { costing, costingOptions, label } = mapTravelModeToValhallaCosting(travelMode);

  const cacheKey = buildCacheKey(`valhalla:route:v2:${travelMode}`, {
    o: [Number(origin.lat.toFixed(5)), Number(origin.lng.toFixed(5))],
    d: [Number(destination.lat.toFixed(5)), Number(destination.lng.toFixed(5))],
  });
  const cached = await getCachedResponse<RawRouteCandidate[]>(cacheKey);
  if (cached) {
    return { routes: cached, providerUsed: "valhalla", cached: true };
  }

  const baseUrl = process.env.VALHALLA_BASE_URL || "https://valhalla1.openstreetmap.de";
  const userAgent =
    process.env.OSM_USER_AGENT ||
    "SafeRoute-Prototype/1.0 (Hackathon PS01; Team Derek.exe)";
  const timeoutMs = Number(process.env.PROVIDER_TIMEOUT_MS || "9000");
  const cacheTtl = Number(process.env.PROVIDER_CACHE_TTL_MINUTES || "60");

  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/route`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": userAgent,
        "X-Client-Id": "SafeRoute-Prototype",
      },
      body: JSON.stringify({
        locations: [
          { lat: origin.lat, lon: origin.lng },
          { lat: destination.lat, lon: destination.lng },
        ],
        costing,
        ...(costingOptions ? { costing_options: costingOptions } : {}),
        alternates: 2,
        directions_type: "instructions",
        units: "kilometers",
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.status === 429) {
      return {
        routes: [],
        providerUsed: "valhalla",
        cached: false,
        errorCode: "RATE_LIMITED",
        errorMessage: "Valhalla routing rate limit reached. Please retry shortly.",
      };
    }

    if (!response.ok) {
      return {
        routes: [],
        providerUsed: "valhalla",
        cached: false,
        errorCode: response.status === 400 ? "NO_ROUTE" : "PROVIDER_ERROR",
        errorMessage: `Valhalla returned HTTP ${response.status}.`,
      };
    }

    const raw = await response.json();
    const parsed = valhallaRouteResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        routes: [],
        providerUsed: "valhalla",
        cached: false,
        errorCode: "PROVIDER_ERROR",
        errorMessage: "Unexpected response schema from Valhalla.",
      };
    }

    const trips = [
      parsed.data.trip,
      ...(parsed.data.alternates ?? []).map((a) => a.trip),
    ];
    const routes = trips
      .map((t, i) => parseValhallaTrip(t, i, travelMode, label))
      .filter((r): r is RawRouteCandidate => r !== null);

    if (routes.length === 0) {
      return {
        routes: [],
        providerUsed: "valhalla",
        cached: false,
        errorCode: "NO_ROUTE",
        errorMessage: "No route found between these coordinates.",
      };
    }

    await setCachedResponse(cacheKey, "valhalla", routes, cacheTtl);

    return {
      routes,
      providerUsed: "valhalla",
      cached: false,
    };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      routes: [],
      providerUsed: "valhalla",
      cached: false,
      errorCode: isTimeout ? "TIMEOUT" : "PROVIDER_ERROR",
      errorMessage: isTimeout
        ? "Valhalla routing request timed out."
        : "Unable to connect to Valhalla routing service.",
    };
  }
}

/**
 * Retrieves genuine OpenStreetMap infrastructure tags (road_class, use, sidewalk, surface)
 * along a route geometry via Valhalla /trace_attributes. Returns [] gracefully if disabled or unavailable.
 */
export async function fetchValhallaTraceAttributes(
  coordinates: LatLng[],
  encodedPolyline6?: string,
  travelMode: TravelMode = "walk"
): Promise<{ edges: RouteEdgeAttribute[]; status: "ok" | "disabled" | "unavailable" }> {
  if (process.env.ENABLE_VALHALLA_ATTRIBUTES === "false" || coordinates.length < 2) {
    return { edges: [], status: "disabled" };
  }

  const traceCosting = travelMode === "walk" ? "pedestrian" : "auto";

  // Preserve exact index mapping when downsampling external geometries (up to 300 points)
  const sampled: LatLng[] = [];
  const sampledIndices: number[] = [];
  const step = Math.max(1, Math.floor(coordinates.length / 280));
  for (let i = 0; i < coordinates.length; i += step) {
    sampled.push(coordinates[i]!);
    sampledIndices.push(i);
  }
  const lastIdx = coordinates.length - 1;
  if (sampledIndices[sampledIndices.length - 1] !== lastIdx) {
    sampled.push(coordinates[lastIdx]!);
    sampledIndices.push(lastIdx);
  }

  const cacheKey = buildCacheKey(`valhalla:trace:v2:${traceCosting}`, {
    first: [Number(sampled[0]!.lat.toFixed(5)), Number(sampled[0]!.lng.toFixed(5))],
    last: [Number(coordinates[lastIdx]!.lat.toFixed(5)), Number(coordinates[lastIdx]!.lng.toFixed(5))],
    count: coordinates.length,
    mid: sampled[Math.floor(sampled.length / 2)],
  });

  const cached = await getCachedResponse<RouteEdgeAttribute[]>(cacheKey);
  if (cached) {
    return { edges: cached, status: "ok" };
  }

  const baseUrl = process.env.VALHALLA_BASE_URL || "https://valhalla1.openstreetmap.de";
  const userAgent =
    process.env.OSM_USER_AGENT ||
    "SafeRoute-Prototype/1.0 (Hackathon PS01; Team Derek.exe)";
  const timeoutMs = Math.min(7000, Number(process.env.PROVIDER_TIMEOUT_MS || "9000"));
  const cacheTtl = Number(process.env.PROVIDER_CACHE_TTL_MINUTES || "60");

  try {
    const bodyPayload = encodedPolyline6
      ? {
          encoded_polyline: encodedPolyline6,
          costing: traceCosting,
          shape_match: "walk_or_snap",
          filters: {
            action: "include",
            attributes: [
              "edge.road_class",
              "edge.use",
              "edge.sidewalk",
              "edge.surface",
              "edge.length",
              "edge.names",
              "edge.begin_shape_index",
              "edge.end_shape_index",
            ],
          },
        }
      : {
          shape: sampled.map((c) => ({ lat: c.lat, lon: c.lng })),
          costing: traceCosting,
          shape_match: "walk_or_snap",
          filters: {
            action: "include",
            attributes: [
              "edge.road_class",
              "edge.use",
              "edge.sidewalk",
              "edge.surface",
              "edge.length",
              "edge.names",
              "edge.begin_shape_index",
              "edge.end_shape_index",
            ],
          },
        };

    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/trace_attributes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": userAgent,
        "X-Client-Id": "SafeRoute-Prototype",
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return { edges: [], status: "unavailable" };
    }

    const raw = await response.json();
    const parsed = valhallaTraceResponseSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.edges) {
      return { edges: [], status: "unavailable" };
    }

    const edges: RouteEdgeAttribute[] = parsed.data.edges.map((e) => {
      const beginMapped = encodedPolyline6
        ? e.begin_shape_index
        : (sampledIndices[Math.min(e.begin_shape_index, sampledIndices.length - 1)] ?? 0);
      const endMapped = encodedPolyline6
        ? e.end_shape_index
        : (sampledIndices[Math.min(e.end_shape_index, sampledIndices.length - 1)] ?? lastIdx);

      return {
        beginShapeIndex: beginMapped,
        endShapeIndex: endMapped,
        roadClass: e.road_class ?? null,
        use: e.use ?? null,
        sidewalk: e.sidewalk ?? null,
        surface: e.surface ?? null,
        lengthKm: e.length ?? 0,
        names: e.names,
      };
    });

    await setCachedResponse(cacheKey, "valhalla-trace", edges, cacheTtl);
    return { edges, status: "ok" };
  } catch {
    return { edges: [], status: "unavailable" };
  }
}
