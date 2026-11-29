import { z } from "zod";
import { getGoogleMapsApiKey } from "@/lib/env";
import { decodePolyline, type LatLng } from "@/lib/safety/geometry";
import type { RawRouteCandidate, RoutingFetchResult, RouteStep, TravelMode } from "./types";

const GOOGLE_ROUTES_ENDPOINT =
  "https://routes.googleapis.com/directions/v2:computeRoutes";

const GOOGLE_FIELD_MASK = [
  "routes.duration",
  "routes.distanceMeters",
  "routes.polyline.encodedPolyline",
  "routes.legs.steps.navigationInstruction",
  "routes.legs.steps.distanceMeters",
  "routes.legs.steps.staticDuration",
].join(",");

const googleRoutesResponseSchema = z.object({
  routes: z
    .array(
      z.object({
        distanceMeters: z.number().optional(),
        duration: z.string().optional(),
        polyline: z
          .object({
            encodedPolyline: z.string().optional(),
          })
          .optional(),
        legs: z
          .array(
            z.object({
              steps: z
                .array(
                  z.object({
                    distanceMeters: z.number().optional(),
                    staticDuration: z.string().optional(),
                    navigationInstruction: z
                      .object({
                        instructions: z.string().optional(),
                      })
                      .optional(),
                  })
                )
                .optional(),
            })
          )
          .optional(),
      })
    )
    .optional(),
});

function mapTravelModeToGoogle(mode: TravelMode): "WALK" | "TWO_WHEELER" | "DRIVE" {
  switch (mode) {
    case "two_wheeler":
      return "TWO_WHEELER";
    case "drive":
      return "DRIVE";
    case "walk":
    default:
      return "WALK";
  }
}

export function parseGoogleDurationSeconds(durationStr?: string): number {
  if (!durationStr) return 0;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(durationStr.trim());
  if (!match) return 0;
  return Math.round(Number(match[1]));
}

/**
 * Queries Google Maps Platform Routes API v2 (computeRoutes).
 * IMPORTANT: Per Google Maps Platform Terms of Service, route responses,
 * polylines, and durations are NEVER cached in PostgreSQL.
 */
export async function fetchGoogleRoutes(
  origin: LatLng,
  destination: LatLng,
  travelMode: TravelMode
): Promise<RoutingFetchResult> {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    return {
      routes: [],
      providerUsed: "google-routes",
      cached: false,
      errorCode: "MISSING_API_KEY",
      errorMessage:
        "GOOGLE_MAPS_API_KEY is not configured; falling back to OpenStreetMap routing.",
    };
  }

  const googleMode = mapTravelModeToGoogle(travelMode);
  const timeoutMs = Number(process.env.PROVIDER_TIMEOUT_MS || "9000");

  const requestBody: Record<string, unknown> = {
    origin: {
      location: {
        latLng: {
          latitude: origin.lat,
          longitude: origin.lng,
        },
      },
    },
    destination: {
      location: {
        latLng: {
          latitude: destination.lat,
          longitude: destination.lng,
        },
      },
    },
    travelMode: googleMode,
    computeAlternativeRoutes: true,
    polylineQuality: "HIGH_QUALITY",
    polylineEncoding: "ENCODED_POLYLINE",
    units: "METRIC",
  };

  // Official Google Routes API rule: routingPreference is valid ONLY for DRIVE / TWO_WHEELER
  if (googleMode === "DRIVE" || googleMode === "TWO_WHEELER") {
    requestBody.routingPreference = "TRAFFIC_AWARE";
  }

  try {
    const response = await fetch(GOOGLE_ROUTES_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": GOOGLE_FIELD_MASK,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.status === 401 || response.status === 403) {
      return {
        routes: [],
        providerUsed: "google-routes",
        cached: false,
        errorCode: "AUTH_ERROR",
        errorMessage:
          "Google Maps Routes API rejected credentials or quota permissions; falling back to OpenStreetMap routing.",
      };
    }

    if (response.status === 429) {
      return {
        routes: [],
        providerUsed: "google-routes",
        cached: false,
        errorCode: "RATE_LIMITED",
        errorMessage: "Google Maps Routes API rate limit reached.",
      };
    }

    if (!response.ok) {
      return {
        routes: [],
        providerUsed: "google-routes",
        cached: false,
        errorCode: "PROVIDER_ERROR",
        errorMessage: `Google Maps Routes API returned HTTP ${response.status}.`,
      };
    }

    const raw = await response.json();
    const parsed = googleRoutesResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        routes: [],
        providerUsed: "google-routes",
        cached: false,
        errorCode: "PROVIDER_ERROR",
        errorMessage: "Google Maps Routes API returned an unexpected payload structure.",
      };
    }

    const rawRoutes = parsed.data.routes ?? [];
    if (rawRoutes.length === 0) {
      return {
        routes: [],
        providerUsed: "google-routes",
        cached: false,
        errorCode: "NO_ROUTE",
        errorMessage: "Google Maps Routes API found no routes between these points.",
      };
    }

    const routes: RawRouteCandidate[] = [];
    for (let idx = 0; idx < Math.min(3, rawRoutes.length); idx++) {
      const r = rawRoutes[idx]!;
      const encoded = r.polyline?.encodedPolyline;
      if (!encoded) continue;
      const coordinates = decodePolyline(encoded, 5);
      if (coordinates.length < 2) continue;

      const distanceMeters = Math.round(r.distanceMeters ?? 0);
      const durationSeconds = parseGoogleDurationSeconds(r.duration);
      const rawSteps = r.legs?.[0]?.steps ?? [];
      const steps: RouteStep[] = rawSteps.map((s) => ({
        instruction:
          s.navigationInstruction?.instructions?.trim() || "Continue along route",
        streetName: null,
        distanceMeters: Math.round(s.distanceMeters ?? 0),
        durationSeconds: parseGoogleDurationSeconds(s.staticDuration),
      }));

      routes.push({
        id: `google-routes-${travelMode}-${idx + 1}`,
        provider: "google-routes",
        travelMode,
        isDemo: false,
        distanceMeters,
        durationSeconds,
        coordinates,
        steps,
        geometrySourceLabel: `Google Maps Routes API (${googleMode})`,
        attribution: "Routing data © Google · Map tiles © OpenStreetMap contributors",
      });
    }

    if (routes.length === 0) {
      return {
        routes: [],
        providerUsed: "google-routes",
        cached: false,
        errorCode: "NO_ROUTE",
        errorMessage: "Google Maps Routes API returned empty route geometries.",
      };
    }

    return {
      routes,
      providerUsed: "google-routes",
      cached: false,
    };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      routes: [],
      providerUsed: "google-routes",
      cached: false,
      errorCode: isTimeout ? "TIMEOUT" : "PROVIDER_ERROR",
      errorMessage: isTimeout
        ? "Google Maps Routes API request timed out."
        : "Unable to connect to Google Maps Routes API.",
    };
  }
}
