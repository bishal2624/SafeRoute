import { z } from "zod";
import { boundingBoxFromCoordinates, type LatLng } from "@/lib/safety/geometry";
import type { LightingObservation } from "@/lib/safety/scoring";
import { buildCacheKey, getCachedResponse, setCachedResponse } from "@/lib/integrations/cache";

const overpassResponseSchema = z.object({
  elements: z
    .array(
      z.object({
        center: z
          .object({
            lat: z.number(),
            lon: z.number(),
          })
          .optional(),
        tags: z.record(z.string(), z.string()).optional(),
      })
    )
    .optional(),
});

export async function fetchOverpassLighting(
  coordinates: LatLng[]
): Promise<{
  observations: LightingObservation[];
  status: "ok" | "disabled" | "unavailable" | "bbox_too_large";
}> {
  if (process.env.ENABLE_OVERPASS_LIGHTING === "false") {
    return { observations: [], status: "disabled" };
  }

  const bbox = boundingBoxFromCoordinates(coordinates, 0.0015);
  if (!bbox) return { observations: [], status: "unavailable" };

  // Tightly bound spatial scope per Overpass fair-use policy
  const latSpan = bbox.maxLat - bbox.minLat;
  const lngSpan = bbox.maxLng - bbox.minLng;
  if (latSpan * lngSpan > 0.04) {
    return { observations: [], status: "bbox_too_large" };
  }

  const cacheKey = buildCacheKey("overpass:lit:v1", {
    s: Number(bbox.minLat.toFixed(3)),
    w: Number(bbox.minLng.toFixed(3)),
    n: Number(bbox.maxLat.toFixed(3)),
    e: Number(bbox.maxLng.toFixed(3)),
  });

  const cached = await getCachedResponse<LightingObservation[]>(cacheKey);
  if (cached) {
    return { observations: cached, status: "ok" };
  }

  const url = process.env.OVERPASS_API_URL || "https://overpass-api.de/api/interpreter";
  const userAgent =
    process.env.OSM_USER_AGENT ||
    "SafeRoute-Prototype/1.0 (Hackathon PS01; Team Derek.exe)";
  const timeoutMs = Math.min(5500, Number(process.env.PROVIDER_TIMEOUT_MS || "9000"));
  const cacheTtl = Number(process.env.PROVIDER_CACHE_TTL_MINUTES || "60");

  const query = `[out:json][timeout:5];way["highway"]["lit"](${bbox.minLat.toFixed(4)},${bbox.minLng.toFixed(4)},${bbox.maxLat.toFixed(4)},${bbox.maxLng.toFixed(4)});out tags center 120;`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": userAgent,
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return { observations: [], status: "unavailable" };
    }

    const raw = await response.json();
    const parsed = overpassResponseSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.elements) {
      return { observations: [], status: "unavailable" };
    }

    const observations: LightingObservation[] = [];
    for (const el of parsed.data.elements) {
      if (!el.center || !el.tags?.lit) continue;
      const litVal = el.tags.lit.toLowerCase();
      const lit: "yes" | "no" | "unknown" =
        litVal === "yes" || litVal === "24/7" || litVal === "automatic"
          ? "yes"
          : litVal === "no" || litVal === "disused"
            ? "no"
            : "unknown";
      observations.push({
        lat: el.center.lat,
        lng: el.center.lon,
        lit,
      });
    }

    await setCachedResponse(cacheKey, "overpass", observations, cacheTtl);
    return { observations, status: "ok" };
  } catch {
    // Graceful fallback: missing lighting remains explicitly "unknown"
    return { observations: [], status: "unavailable" };
  }
}
