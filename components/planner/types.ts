export interface LatLng {
  lat: number;
  lng: number;
}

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

export interface RouteStep {
  instruction: string;
  streetName: string | null;
  distanceMeters: number;
  durationSeconds: number;
}

export interface SafetyReason {
  code: string;
  severity: "info" | "caution" | "warning";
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
  exposureIndex: number;
  relativeEstimate: number | null;
  exposureTier:
    | "LOWER_EXPOSURE"
    | "MODERATE_EXPOSURE"
    | "ELEVATED_EXPOSURE"
    | "LIMITED_INFORMATION";
  exposureLabel: string;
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

export type TravelMode = "walk" | "two_wheeler" | "drive";
export type RoutePreference = "safest" | "balanced" | "lower_exposure" | "fastest";

export interface SafestSelectionSummary {
  recommendedRouteId: string;
  label: string;
  reason: string;
  hasInsufficientData: boolean;
  hasIncompleteData: boolean;
  uncertaintyDisclosure: string | null;
}

export type RoutingProviderId =
  | "google-routes"
  | "valhalla"
  | "osrm-foot"
  | "demo-synthetic-graph";

export interface PlannedRouteCandidate {
  id: string;
  provider: RoutingProviderId;
  travelMode: TravelMode;
  isDemo: boolean;
  distanceMeters: number;
  durationSeconds: number;
  coordinates: LatLng[];
  steps: RouteStep[];
  geometrySourceLabel: string;
  attribution: string;
  rank: number;
  tradeOffSummary: string;
  evaluation: RouteSafetyEvaluation;
}

export interface PlanRoutesResponse {
  mode: "live" | "demo";
  travelMode: TravelMode;
  preference: RoutePreference;
  departureContext: "daytime" | "nighttime";
  providerUsed: RoutingProviderId;
  providerNotice: string | null;
  cached: boolean;
  enrichmentStatus: {
    osmInfrastructure: "ok" | "disabled" | "unavailable" | "synthetic_demo";
    osmLighting: "ok" | "disabled" | "unavailable" | "bbox_too_large" | "synthetic_demo";
  };
  safestRecommendation: SafestSelectionSummary | null;
  routes: PlannedRouteCandidate[];
  disclaimer: string;
}

export interface SafetyReportItem {
  id: string;
  category:
    | "POOR_LIGHTING"
    | "UNSAFE_CROSSING"
    | "ROAD_HAZARD"
    | "HARASSMENT"
    | "SUSPICIOUS_ACTIVITY"
    | "OBSTRUCTION"
    | "OTHER";
  severity: number;
  description: string;
  lat: number;
  lng: number;
  occurredAt: string;
  expiresAt: string | null;
  status: "UNVERIFIED" | "RESOLVED" | "HIDDEN" | "REJECTED";
  source: "COMMUNITY" | "DEMO";
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  authorDisplayName: string;
  isMine: boolean;
  confirmationsCount: number;
  viewerHasConfirmed: boolean;
}

export interface JourneySummary {
  id: string;
  originLabel: string;
  destinationLabel: string;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  isFreeForm: boolean;
  isDemo: boolean;
  status:
    | "ACTIVE"
    | "COMPLETED_SAFE"
    | "OVERDUE"
    | "SOS"
    | "EXPIRED"
    | "CANCELLED"
    | "REVOKED";
  startedAt: string;
  expectedArrivalAt: string;
  endedAt: string | null;
  lastCheckInAt: string | null;
  sosTriggeredAt: string | null;
  hasActiveShare?: boolean;
  shareExpiresAt: string | null;
  shareRevokedAt?: string | null;
  latestLocation?: {
    lat: number;
    lng: number;
    accuracyMeters: number | null;
    capturedAt: string;
  } | null;
  locationFreshness?: {
    isStale: boolean;
    ageMinutes: number | null;
    label: string;
  };
}
