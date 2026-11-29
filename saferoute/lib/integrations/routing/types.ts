import type { LatLng } from "@/lib/safety/geometry";

export type TravelMode = "walk" | "two_wheeler" | "drive";
export type RoutePreference = "safest" | "balanced" | "lower_exposure" | "fastest";

export type RoutingProviderId =
  | "google-routes"
  | "valhalla"
  | "osrm-foot"
  | "demo-synthetic-graph";

export interface RouteStep {
  instruction: string;
  streetName: string | null;
  distanceMeters: number;
  durationSeconds: number;
}

export interface RawRouteCandidate {
  id: string;
  provider: RoutingProviderId;
  travelMode: TravelMode;
  isDemo: boolean;
  distanceMeters: number;
  durationSeconds: number;
  coordinates: LatLng[];
  encodedPolyline6?: string;
  steps: RouteStep[];
  geometrySourceLabel: string;
  attribution: string;
}

export interface RoutingFetchResult {
  routes: RawRouteCandidate[];
  providerUsed: RoutingProviderId;
  cached: boolean;
  notice?: string;
  errorCode?:
    | "MISSING_API_KEY"
    | "AUTH_ERROR"
    | "NO_ROUTE"
    | "TIMEOUT"
    | "RATE_LIMITED"
    | "PROVIDER_ERROR";
  errorMessage?: string;
}
