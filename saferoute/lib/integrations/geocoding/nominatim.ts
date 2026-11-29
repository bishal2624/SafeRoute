import { z } from "zod";
import { buildCacheKey, getCachedResponse, setCachedResponse } from "@/lib/integrations/cache";

export interface GeocodeCandidate {
  id: string;
  label: string;
  title?: string;
  subtitle?: string;
  placeCategory?: string;
  lat: number;
  lng: number;
  source: "nominatim" | "demo";
  attribution: string;
}

export interface GeocodeResult {
  candidates: GeocodeCandidate[];
  provider: "nominatim" | "demo";
  cached: boolean;
  errorCode?: "TIMEOUT" | "RATE_LIMITED" | "PROVIDER_ERROR" | "ABORTED";
  errorMessage?: string;
}

export const DEMO_LANDMARKS: GeocodeCandidate[] = [
  {
    id: "demo-node-station",
    label: "Demo Central Station (Synthetic Landmark)",
    title: "Demo Central Station",
    subtitle: "Synthetic Corridor · Pune Demo District",
    placeCategory: "railway",
    lat: 18.5285,
    lng: 73.8742,
    source: "demo",
    attribution: "SafeRoute Synthetic Demo Dataset (not real transit dispatch)",
  },
  {
    id: "demo-node-campus",
    label: "Demo University North Gate (Synthetic Landmark)",
    title: "Demo University North Gate",
    subtitle: "Synthetic Corridor · Pune Demo District",
    placeCategory: "university",
    lat: 18.5152,
    lng: 73.8424,
    source: "demo",
    attribution: "SafeRoute Synthetic Demo Dataset",
  },
  {
    id: "demo-node-market",
    label: "Demo Market Square (Synthetic Landmark)",
    title: "Demo Market Square",
    subtitle: "Synthetic Corridor · Pune Demo District",
    placeCategory: "marketplace",
    lat: 18.5205,
    lng: 73.8568,
    source: "demo",
    attribution: "SafeRoute Synthetic Demo Dataset",
  },
  {
    id: "demo-node-park",
    label: "Demo Riverside Park Entrance (Synthetic Landmark)",
    title: "Demo Riverside Park Entrance",
    subtitle: "Synthetic Corridor · Pune Demo District",
    placeCategory: "park",
    lat: 18.5256,
    lng: 73.8495,
    source: "demo",
    attribution: "SafeRoute Synthetic Demo Dataset",
  },
  {
    id: "demo-node-transit",
    label: "Demo Civic Transit Hub (Synthetic Landmark)",
    title: "Demo Civic Transit Hub",
    subtitle: "Synthetic Corridor · Pune Demo District",
    placeCategory: "station",
    lat: 18.5179,
    lng: 73.8648,
    source: "demo",
    attribution: "SafeRoute Synthetic Demo Dataset",
  },
];

const nominatimItemSchema = z.object({
  place_id: z.union([z.number(), z.string()]),
  display_name: z.string(),
  name: z.string().optional(),
  category: z.string().optional(),
  type: z.string().optional(),
  addresstype: z.string().optional(),
  lat: z.string(),
  lon: z.string(),
});

const nominatimArraySchema = z.array(nominatimItemSchema);

let lastNominatimCallMs = 0;
let nominatimMutex: Promise<void> = Promise.resolve();

function formatCandidateTitleAndSubtitle(item: z.infer<typeof nominatimItemSchema>): {
  title: string;
  subtitle: string;
  placeCategory?: string;
} {
  const parts = item.display_name
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const explicitName = item.name?.trim();
  const title = explicitName && explicitName.length > 0 ? explicitName : parts[0] || item.display_name;
  const remaining = parts[0] === title ? parts.slice(1, 4) : parts.slice(0, 3);
  const subtitle = remaining.join(", ");
  const placeCategory = item.category || item.addresstype || item.type;
  return { title, subtitle, placeCategory };
}

export function searchDemoLandmarks(query: string): GeocodeResult {
  const q = query.trim().toLowerCase();
  const filtered = DEMO_LANDMARKS.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      (item.title?.toLowerCase().includes(q) ?? false)
  );
  return {
    candidates: filtered,
    provider: "demo",
    cached: false,
  };
}

export async function searchGeocode(
  query: string,
  mode: "live" | "demo",
  signal?: AbortSignal
): Promise<GeocodeResult> {
  const provider =
    mode === "demo"
      ? "demo"
      : process.env.GEOCODING_PROVIDER === "demo"
        ? "demo"
        : "nominatim";

  if (provider === "demo") {
    return searchDemoLandmarks(query);
  }

  const normalized = query.trim().toLowerCase();
  const cacheKey = buildCacheKey("nominatim:v2", { q: normalized });
  const cached = await getCachedResponse<GeocodeCandidate[]>(cacheKey);
  if (cached) {
    return {
      candidates: cached,
      provider: "nominatim",
      cached: true,
    };
  }

  const baseUrl = process.env.NOMINATIM_BASE_URL || "https://nominatim.openstreetmap.org";
  const userAgent =
    process.env.OSM_USER_AGENT ||
    "SafeRoute-Prototype/1.0 (Hackathon PS01; Team Derek.exe)";
  const timeoutMs = Number(process.env.PROVIDER_TIMEOUT_MS || "9000");
  const cacheTtl = Number(process.env.PROVIDER_CACHE_TTL_MINUTES || "60");

  // Serialize upstream uncached Nominatim calls to strictly honor 1 req/sec usage policy
  const runThrottledFetch = async (): Promise<GeocodeResult> => {
    if (signal?.aborted) {
      return { candidates: [], provider: "nominatim", cached: false, errorCode: "ABORTED" };
    }

    const elapsed = Date.now() - lastNominatimCallMs;
    if (elapsed < 1050) {
      await new Promise<void>((resolve) => setTimeout(resolve, 1050 - elapsed));
    }
    if (signal?.aborted) {
      return { candidates: [], provider: "nominatim", cached: false, errorCode: "ABORTED" };
    }
    lastNominatimCallMs = Date.now();

    try {
      const url = `${baseUrl.replace(/\/$/, "")}/search?q=${encodeURIComponent(
        query.trim()
      )}&format=jsonv2&limit=6&addressdetails=1`;

      const combinedSignal = signal
        ? AbortSignal.any([AbortSignal.timeout(timeoutMs), signal])
        : AbortSignal.timeout(timeoutMs);

      const response = await fetch(url, {
        method: "GET",
        headers: {
          "User-Agent": userAgent,
          Accept: "application/json",
        },
        signal: combinedSignal,
      });

      if (response.status === 429) {
        return {
          candidates: [],
          provider: "nominatim",
          cached: false,
          errorCode: "RATE_LIMITED",
          errorMessage:
            "Geocoding service rate limit reached. Please wait a few seconds or select points on the map.",
        };
      }

      if (!response.ok) {
        return {
          candidates: [],
          provider: "nominatim",
          cached: false,
          errorCode: "PROVIDER_ERROR",
          errorMessage: `Geocoding provider returned HTTP ${response.status}.`,
        };
      }

      const raw = await response.json();
      const parsed = nominatimArraySchema.safeParse(raw);
      if (!parsed.success) {
        return {
          candidates: [],
          provider: "nominatim",
          cached: false,
          errorCode: "PROVIDER_ERROR",
          errorMessage: "Geocoding provider returned an unexpected response shape.",
        };
      }

      const candidates: GeocodeCandidate[] = parsed.data
        .map((item) => {
          const { title, subtitle, placeCategory } = formatCandidateTitleAndSubtitle(item);
          return {
            id: String(item.place_id),
            label: item.display_name,
            title,
            subtitle,
            placeCategory,
            lat: Number(item.lat),
            lng: Number(item.lon),
            source: "nominatim" as const,
            attribution: "Data © OpenStreetMap contributors (Nominatim)",
          };
        })
        .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng));

      await setCachedResponse(cacheKey, "nominatim", candidates, cacheTtl);

      return {
        candidates,
        provider: "nominatim",
        cached: false,
      };
    } catch (err) {
      if (signal?.aborted) {
        return { candidates: [], provider: "nominatim", cached: false, errorCode: "ABORTED" };
      }
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      return {
        candidates: [],
        provider: "nominatim",
        cached: false,
        errorCode: isTimeout ? "TIMEOUT" : "PROVIDER_ERROR",
        errorMessage: isTimeout
          ? "Geocoding request timed out. You can click directly on the map or use Demonstration Mode."
          : "Unable to reach the geocoding service right now. You can select points on the map or use Demonstration Mode.",
      };
    }
  };

  let res!: GeocodeResult;
  nominatimMutex = nominatimMutex.then(async () => {
    res = await runThrottledFetch();
  });
  await nominatimMutex;
  return res;
}
