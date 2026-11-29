import { z } from "zod";
import type { LatLng } from "@/lib/safety/geometry";
import { buildCacheKey, getCachedResponse, setCachedResponse } from "@/lib/integrations/cache";
import type { RawRouteCandidate, RoutingFetchResult, RouteStep } from "./types";

const osrmStepSchema = z.object({
  distance: z.number(),
  duration: z.number(),
  name: z.string().optional(),
  maneuver: z
    .object({
      type: z.string(),
      modifier: z.string().optional(),
    })
    .optional(),
});

const osrmResponseSchema = z.object({
  code: z.string(),
  routes: z
    .array(
      z.object({
        distance: z.number(),
        duration: z.number(),
        geometry: z.object({
          type: z.literal("LineString"),
          coordinates: z.array(z.tuple([z.number(), z.number()])),
        }),
        legs: z
          .array(
            z.object({
              steps: z.array(osrmStepSchema).optional(),
            })
          )
          .optional(),
      })
    )
    .optional(),
});

function formatOsrmInstruction(step: z.infer<typeof osrmStepSchema>): string {
  const type = step.maneuver?.type ?? "continue";
  const mod = step.maneuver?.modifier ? ` ${step.maneuver.modifier}` : "";
  const road = step.name && step.name.trim().length > 0 ? ` onto ${step.name.trim()}` : "";
  if (type === "depart") return `Start walking${road}`;
  if (type === "arrive") return `Arrive at destination${road}`;
  return `${type.charAt(0).toUpperCase() + type.slice(1)}${mod}${road}`;
}

let lastOsrmCallMs = 0;

export async function fetchOsrmFootRoutes(
  origin: LatLng,
  destination: LatLng
): Promise<RoutingFetchResult> {
  const cacheKey = buildCacheKey("osrm-foot:v2:walk", {
    o: [Number(origin.lat.toFixed(5)), Number(origin.lng.toFixed(5))],
    d: [Number(destination.lat.toFixed(5)), Number(destination.lng.toFixed(5))],
  });

  const cached = await getCachedResponse<RawRouteCandidate[]>(cacheKey);
  if (cached) {
    return {
      routes: cached,
      providerUsed: "osrm-foot",
      cached: true,
    };
  }

  const baseUrl =
    process.env.OSRM_FOOT_BASE_URL || "https://routing.openstreetmap.de/routed-foot";
  const userAgent =
    process.env.OSM_USER_AGENT ||
    "SafeRoute-Prototype/1.0 (Hackathon PS01; Team Derek.exe)";
  const timeoutMs = Number(process.env.PROVIDER_TIMEOUT_MS || "9000");
  const cacheTtl = Number(process.env.PROVIDER_CACHE_TTL_MINUTES || "60");

  // Respect FOSSGIS 1 req/sec usage limit
  const elapsed = Date.now() - lastOsrmCallMs;
  if (elapsed < 1050) {
    await new Promise((r) => setTimeout(r, 1050 - elapsed));
  }
  lastOsrmCallMs = Date.now();

  try {
    const url = `${baseUrl.replace(/\/$/, "")}/route/v1/foot/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?alternatives=true&steps=true&geometries=geojson&overview=full`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": userAgent,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.status === 429) {
      return {
        routes: [],
        providerUsed: "osrm-foot",
        cached: false,
        errorCode: "RATE_LIMITED",
        errorMessage: "Pedestrian routing server rate limit reached. Please retry shortly.",
      };
    }

    if (!response.ok) {
      return {
        routes: [],
        providerUsed: "osrm-foot",
        cached: false,
        errorCode: "PROVIDER_ERROR",
        errorMessage: `Pedestrian routing service returned HTTP ${response.status}.`,
      };
    }

    const raw = await response.json();
    const parsed = osrmResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        routes: [],
        providerUsed: "osrm-foot",
        cached: false,
        errorCode: "PROVIDER_ERROR",
        errorMessage: "Routing provider returned an invalid payload.",
      };
    }

    if (parsed.data.code !== "Ok" || !parsed.data.routes || parsed.data.routes.length === 0) {
      return {
        routes: [],
        providerUsed: "osrm-foot",
        cached: false,
        errorCode: "NO_ROUTE",
        errorMessage: "No pedestrian route found between these coordinates.",
      };
    }

    const routes: RawRouteCandidate[] = parsed.data.routes.slice(0, 3).map((route, idx) => {
      const coords: LatLng[] = route.geometry.coordinates.map(([lng, lat]) => ({
        lat,
        lng,
      }));
      const rawSteps = route.legs?.[0]?.steps ?? [];
      const steps: RouteStep[] = rawSteps.map((s) => ({
        instruction: formatOsrmInstruction(s),
        streetName: s.name && s.name.trim().length > 0 ? s.name.trim() : null,
        distanceMeters: Math.round(s.distance),
        durationSeconds: Math.round(s.duration),
      }));

      return {
        id: `osrm-foot-${idx + 1}`,
        provider: "osrm-foot",
        travelMode: "walk",
        isDemo: false,
        distanceMeters: Math.round(route.distance),
        durationSeconds: Math.round(route.duration),
        coordinates: coords,
        steps,
        geometrySourceLabel: "FOSSGIS OSRM Foot Graph (OpenStreetMap, ~4.5 km/h)",
        attribution: "Routing via FOSSGIS OSRM routed-foot · Map data © OpenStreetMap contributors",
      };
    });

    await setCachedResponse(cacheKey, "osrm-foot", routes, cacheTtl);

    return {
      routes,
      providerUsed: "osrm-foot",
      cached: false,
    };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      routes: [],
      providerUsed: "osrm-foot",
      cached: false,
      errorCode: isTimeout ? "TIMEOUT" : "PROVIDER_ERROR",
      errorMessage: isTimeout
        ? "Pedestrian routing request timed out."
        : "Unable to connect to pedestrian routing provider.",
    };
  }
}
