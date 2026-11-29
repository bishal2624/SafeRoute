"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  Bike,
  Car,
  ChevronDown,
  ChevronUp,
  Compass,
  Footprints,
  Info,
  LocateFixed,
  MapPin,
  Moon,
  Navigation,
  Shield,
  Sun,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import type { MapPickTarget } from "@/components/map/SafeRouteMap";
import { JourneyPanel } from "./JourneyPanel";
import { LocationAutocompleteInput } from "./LocationAutocompleteInput";
import { ReportsPanel } from "./ReportsPanel";
import type {
  GeocodeCandidate,
  LatLng,
  PlanRoutesResponse,
  PlannedRouteCandidate,
  RoutePreference,
  RoutingProviderId,
  SafetyReportItem,
  TravelMode,
} from "./types";

const SafeRouteMap = dynamic(() => import("@/components/map/SafeRouteMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[var(--sr-panel)] text-xs text-[var(--sr-secondary)]">
      Loading interactive OpenStreetMap view...
    </div>
  ),
});

const DEFAULT_CENTER: LatLng = { lat: 18.523, lng: 73.858 };

const TRAVEL_MODE_LABELS: Record<TravelMode, string> = {
  walk: "Walking",
  two_wheeler: "Two-Wheeler",
  drive: "Driving",
};

const PROVIDER_DISPLAY_NAMES: Record<RoutingProviderId, string> = {
  "google-routes": "Google Maps Routes API",
  valhalla: "FOSSGIS Valhalla (OSM)",
  "osrm-foot": "FOSSGIS OSRM Foot (OSM)",
  "demo-synthetic-graph": "Synthetic Demo Graph",
};

function formatSpeedKmh(distanceMeters: number, durationSeconds: number): string {
  if (durationSeconds <= 0) return "—";
  const kmh = distanceMeters / 1000 / (durationSeconds / 3600);
  return `${kmh.toFixed(1)} km/h avg`;
}

function exposureBadgeClasses(tier: PlannedRouteCandidate["evaluation"]["exposureTier"]): string {
  switch (tier) {
    case "LOWER_EXPOSURE":
      return "bg-[var(--sr-safe-soft)] text-[var(--sr-safe)] border-[#0F766E]/25 dark:border-[#2DD4BF]/30";
    case "MODERATE_EXPOSURE":
      return "bg-[var(--sr-accent-soft)] text-[var(--sr-accent-ink)] border-[#9A6400]/20 dark:border-[#F6B51E]/30";
    case "ELEVATED_EXPOSURE":
      return "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-500/35";
    case "LIMITED_INFORMATION":
      return "bg-[var(--sr-raised)] text-[var(--sr-secondary)] border-[var(--sr-line)]";
  }
}

export function PlannerWorkspace() {
  const searchParams = useSearchParams();
  const initialMode = searchParams.get("mode") === "demo" ? "demo" : "live";
  const { user } = useAuth();

  const [mode, setMode] = useState<"live" | "demo">(initialMode);
  const [activeTab, setActiveTab] = useState<"routes" | "reports" | "journey">("routes");
  const [mapCenter, setMapCenter] = useState<LatLng>(DEFAULT_CENTER);
  const [fitVersion, setFitVersion] = useState(0);

  // Origin & destination
  const [originQuery, setOriginQuery] = useState(
    initialMode === "demo"
      ? "Demo University North Gate (Synthetic Landmark)"
      : "Fergusson College Rd, Pune"
  );
  const [destQuery, setDestQuery] = useState(
    initialMode === "demo"
      ? "Demo Central Station (Synthetic Landmark)"
      : "Pune Junction Railway Station"
  );
  const [origin, setOrigin] = useState<LatLng | null>(
    initialMode === "demo" ? { lat: 18.5152, lng: 73.8424 } : { lat: 18.5177, lng: 73.8415 }
  );
  const [destination, setDestination] = useState<LatLng | null>(
    initialMode === "demo" ? { lat: 18.5285, lng: 73.8742 } : { lat: 18.5289, lng: 73.8744 }
  );

  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  const [pickTarget, setPickTarget] = useState<MapPickTarget>("none");
  const [reportPin, setReportPin] = useState<LatLng | null>(DEFAULT_CENTER);
  const [liveLocation, setLiveLocation] = useState<LatLng | null>(null);

  // Route preferences
  const [travelMode, setTravelMode] = useState<TravelMode>("walk");
  const [departureContext, setDepartureContext] = useState<"daytime" | "nighttime">("nighttime");
  const [preference, setPreference] = useState<RoutePreference>("balanced");
  const [includeDemoInLive, setIncludeDemoInLive] = useState(false);

  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planResult, setPlanResult] = useState<PlanRoutesResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [expandedRouteId, setExpandedRouteId] = useState<string | null>(null);

  // Community reports state
  const [reports, setReports] = useState<SafetyReportItem[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [filterCategory, setFilterCategory] = useState("");
  const [filterStatus, setFilterStatus] = useState("UNVERIFIED");
  const [filterSource, setFilterSource] = useState<"community" | "demo" | "all">(
    initialMode === "demo" ? "demo" : "community"
  );

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filterCategory) qs.set("category", filterCategory);
      if (filterStatus) qs.set("status", filterStatus);
      qs.set("source", filterSource);
      const res = await fetch(`/api/reports?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { reports: SafetyReportItem[] };
        setReports(data.reports);
      }
    } finally {
      setReportsLoading(false);
    }
  }, [filterCategory, filterStatus, filterSource]);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams();
    if (filterCategory) qs.set("category", filterCategory);
    if (filterStatus) qs.set("status", filterStatus);
    qs.set("source", filterSource);
    fetch(`/api/reports?${qs.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { reports: SafetyReportItem[] } | null) => {
        if (active && data) setReports(data.reports);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [filterCategory, filterStatus, filterSource]);

  function switchMode(nextMode: "live" | "demo") {
    setMode(nextMode);
    setPlanResult(null);
    setPlanError(null);
    setGeoMessage(null);

    if (nextMode === "demo") {
      setFilterSource("demo");
      setOriginQuery("Demo University North Gate (Synthetic Landmark)");
      setDestQuery("Demo Central Station (Synthetic Landmark)");
      setOrigin({ lat: 18.5152, lng: 73.8424 });
      setDestination({ lat: 18.5285, lng: 73.8742 });
      setFitVersion((v) => v + 1);
    } else {
      setFilterSource("community");
      setOriginQuery("Fergusson College Rd, Pune");
      setDestQuery("Pune Junction Railway Station");
      setOrigin({ lat: 18.5177, lng: 73.8415 });
      setDestination({ lat: 18.5289, lng: 73.8744 });
      setFitVersion((v) => v + 1);
    }
  }

  function handleUseMyLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoMessage("Browser geolocation is unavailable in this environment.");
      return;
    }
    setGeoMessage("Requesting current location...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setOrigin(coords);
        setOriginQuery(`My Location (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`);
        setMapCenter(coords);
        setFitVersion((v) => v + 1);
        setGeoMessage("Origin updated from browser location.");
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGeoMessage("Location permission denied. Search or click the map instead.");
        } else {
          setGeoMessage(`Geolocation failed: ${err.message}`);
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function handleSwapOriginDestination() {
    setOrigin(destination);
    setDestination(origin);
    setOriginQuery(destQuery);
    setDestQuery(originQuery);
    setGeoMessage(null);
    setPlanResult(null);
  }

  async function handlePlanRoutes(overridePreference?: RoutePreference) {
    const activePreference = overridePreference ?? preference;
    if (!origin || !destination) {
      setPlanError("Select both an origin and a destination first.");
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine && mode === "live") {
      setPlanError(
        "You appear to be offline. Live OpenStreetMap routing requires connectivity, or switch to Demonstration Mode."
      );
      return;
    }

    setPlanLoading(true);
    setPlanError(null);
    try {
      const res = await fetch("/api/routes/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: { ...origin, label: originQuery },
          destination: { ...destination, label: destQuery },
          travelMode,
          departureContext,
          preference: activePreference,
          mode,
          includeDemoReports: mode === "demo" ? true : includeDemoInLive,
        }),
      });
      const data = (await res.json()) as PlanRoutesResponse & {
        error?: { message?: string };
      };
      if (!res.ok) {
        setPlanError(data.error?.message || "Failed to retrieve pedestrian routes.");
        setPlanResult(null);
        return;
      }

      setPlanResult(data);
      const firstId = data.routes[0]?.id ?? null;
      setSelectedRouteId(firstId);
      setExpandedRouteId(firstId);
      setFitVersion((v) => v + 1);
    } catch {
      setPlanError("Network error while planning routes.");
    } finally {
      setPlanLoading(false);
    }
  }

  function handleMapClick(coords: LatLng) {
    if (pickTarget === "origin") {
      setOrigin(coords);
      setOriginQuery(`Map pin (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`);
      setPickTarget("none");
    } else if (pickTarget === "destination") {
      setDestination(coords);
      setDestQuery(`Map pin (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`);
      setPickTarget("none");
    } else if (pickTarget === "report") {
      setReportPin(coords);
      setPickTarget("none");
    }
  }

  async function handleConfirmReport(reportId: string) {
    const res = await fetch(`/api/reports/${reportId}/confirm`, { method: "POST" });
    if (res.ok) {
      await loadReports();
      if (planResult) void handlePlanRoutes();
    }
  }

  async function handleResolveReport(reportId: string) {
    const res = await fetch(`/api/reports/${reportId}/resolve`, { method: "POST" });
    if (res.ok) {
      await loadReports();
      if (planResult) void handlePlanRoutes();
    }
  }

  async function handleDeleteReport(reportId: string) {
    const res = await fetch(`/api/reports/${reportId}`, { method: "DELETE" });
    if (res.ok) {
      await loadReports();
      if (planResult) void handlePlanRoutes();
    }
  }

  const selectedRoute = useMemo(
    () =>
      planResult?.routes.find((r) => r.id === selectedRouteId) ??
      planResult?.routes[0] ??
      null,
    [planResult, selectedRouteId]
  );

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col bg-[var(--sr-page)] lg:h-[calc(100vh-84px)] lg:flex-row lg:gap-4 lg:px-5 lg:pb-4">
      {/* Map Canvas (Top on mobile, Right on desktop) */}
      <div className="relative order-1 h-[340px] w-full shrink-0 border-b border-[var(--sr-line)] lg:order-2 lg:h-full lg:flex-1 lg:overflow-hidden lg:rounded-3xl lg:border lg:shadow-[0_18px_40px_-24px_rgba(20,22,27,0.28)]">
        <SafeRouteMap
          center={mapCenter}
          origin={origin}
          destination={destination}
          reportPin={activeTab === "reports" ? reportPin : null}
          liveLocation={liveLocation}
          routes={planResult?.routes ?? []}
          selectedRouteId={selectedRouteId}
          reports={reports}
          pickTarget={pickTarget}
          onMapClick={handleMapClick}
          onSelectRoute={(id) => {
            setSelectedRouteId(id);
            setExpandedRouteId(id);
          }}
          onConfirmReport={user ? handleConfirmReport : undefined}
          onResolveReport={user ? handleResolveReport : undefined}
          fitVersion={fitVersion}
        />

        {pickTarget !== "none" && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-[400] -translate-x-1/2 rounded-full border border-[var(--sr-line)] bg-[#14161B] px-4 py-1.5 text-xs font-medium text-[#F6B51E] shadow-lg">
            Click anywhere on the map to set{" "}
            {pickTarget === "origin"
              ? "Origin (A)"
              : pickTarget === "destination"
                ? "Destination (B)"
                : "Report Pin"}
          </div>
        )}
      </div>

      {/* Control Sidebar (Bottom on mobile, Left on desktop) */}
      <aside className="order-2 flex w-full flex-col bg-[var(--sr-panel)] lg:order-1 lg:h-full lg:w-[448px] lg:shrink-0 lg:overflow-hidden lg:rounded-3xl lg:border lg:border-[var(--sr-line)] lg:shadow-[0_18px_40px_-24px_rgba(20,22,27,0.2)]">
        {/* Mode Switch & Banner */}
        <div className="border-b border-[var(--sr-line)] bg-[var(--sr-card)]/92 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--sr-muted)]">Data Mode</span>
            <div className="inline-flex rounded-xl bg-[var(--sr-raised)] p-1">
              <button
                type="button"
                onClick={() => switchMode("live")}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                  mode === "live"
                    ? "bg-[var(--sr-ink)] text-[var(--sr-page)] shadow-2xs"
                    : "text-[var(--sr-secondary)] hover:text-[var(--sr-ink)]"
                }`}
              >
                Live OSM
              </button>
              <button
                type="button"
                onClick={() => switchMode("demo")}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                  mode === "demo"
                    ? "bg-[#F6B51E] text-[#14161B] shadow-2xs"
                    : "text-[var(--sr-secondary)] hover:text-[var(--sr-ink)]"
                }`}
              >
                Demonstration
              </button>
            </div>
          </div>

          {mode === "demo" && (
            <div className="mt-2.5 rounded-xl border border-[#9A6400]/25 bg-[var(--sr-accent-soft)] p-2.5 text-[11px] leading-relaxed text-[var(--sr-secondary)]">
              <strong className="font-semibold text-[var(--sr-ink)]">Demonstration Mode Active:</strong>{" "}
              Uses an explicitly synthetic corridor graph and synthetic reports—NOT live street
              directions or real safety events.
            </div>
          )}

          {/* Primary Tabs */}
          <div
            role="tablist"
            aria-label="Planner workspace sections"
            className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-[var(--sr-raised)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "routes"}
              onClick={() => setActiveTab("routes")}
              className={`rounded-lg py-2 text-xs font-medium transition ${
                activeTab === "routes"
                  ? "bg-[var(--sr-card)] text-[var(--sr-ink)] shadow-2xs"
                  : "text-[var(--sr-secondary)] hover:text-[var(--sr-ink)]"
              }`}
            >
              Plan Route
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "reports"}
              onClick={() => setActiveTab("reports")}
              className={`rounded-lg py-2 text-xs font-medium transition ${
                activeTab === "reports"
                  ? "bg-[var(--sr-card)] text-[var(--sr-ink)] shadow-2xs"
                  : "text-[var(--sr-secondary)] hover:text-[var(--sr-ink)]"
              }`}
            >
              Reports ({reports.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "journey"}
              onClick={() => setActiveTab("journey")}
              className={`rounded-lg py-2 text-xs font-medium transition ${
                activeTab === "journey"
                  ? "bg-[var(--sr-card)] text-[var(--sr-ink)] shadow-2xs"
                  : "text-[var(--sr-secondary)] hover:text-[var(--sr-ink)]"
              }`}
            >
              Journey / SOS
            </button>
          </div>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {activeTab === "routes" && (
            <div className="space-y-4">
              {/* Origin / Destination Form */}
              <div className="space-y-3 rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-4 shadow-[0_1px_2px_rgba(20,22,27,0.04)]">
                <div className="relative z-20">
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="origin-input"
                      className="text-xs font-medium text-[var(--sr-secondary)]"
                    >
                      Origin (A)
                    </label>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleUseMyLocation}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--sr-safe)] hover:underline"
                      >
                        <LocateFixed className="h-3 w-3" aria-hidden="true" />
                        Use my location
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPickTarget((prev) => (prev === "origin" ? "none" : "origin"))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--sr-muted)] hover:text-[var(--sr-ink)]"
                      >
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        {pickTarget === "origin" ? "Cancel" : "Pick on map"}
                      </button>
                    </div>
                  </div>

                  <LocationAutocompleteInput
                    key={`origin-${mode}`}
                    id="origin-input"
                    value={originQuery}
                    selectedCoordinates={origin}
                    mode={mode}
                    placeholder="Enter road, landmark, station, or area..."
                    searchAriaLabel="Search origin"
                    onChangeText={(text) => {
                      setOriginQuery(text);
                      setOrigin(null);
                      setGeoMessage(null);
                    }}
                    onSelectCandidate={(candidate: GeocodeCandidate) => {
                      setOrigin({ lat: candidate.lat, lng: candidate.lng });
                      setOriginQuery(candidate.label);
                      setMapCenter({ lat: candidate.lat, lng: candidate.lng });
                      setFitVersion((v) => v + 1);
                      setGeoMessage(null);
                    }}
                    onClear={() => {
                      setOrigin(null);
                      setGeoMessage(null);
                    }}
                    onStatusMessage={setGeoMessage}
                  />
                </div>

                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handleSwapOriginDestination}
                    aria-label="Swap origin and destination"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] px-3 py-1 text-[11px] font-medium text-[var(--sr-secondary)] transition hover:bg-[var(--sr-raised)] hover:text-[var(--sr-ink)]"
                  >
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    Swap
                  </button>
                </div>

                <div className="relative z-10">
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="dest-input"
                      className="text-xs font-medium text-[var(--sr-secondary)]"
                    >
                      Destination (B)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setPickTarget((prev) =>
                          prev === "destination" ? "none" : "destination"
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--sr-muted)] hover:text-[var(--sr-ink)]"
                    >
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      {pickTarget === "destination" ? "Cancel" : "Pick on map"}
                    </button>
                  </div>

                  <LocationAutocompleteInput
                    key={`dest-${mode}`}
                    id="dest-input"
                    value={destQuery}
                    selectedCoordinates={destination}
                    mode={mode}
                    placeholder="Enter destination landmark, road, or station..."
                    searchAriaLabel="Search destination"
                    onChangeText={(text) => {
                      setDestQuery(text);
                      setDestination(null);
                      setGeoMessage(null);
                    }}
                    onSelectCandidate={(candidate: GeocodeCandidate) => {
                      setDestination({ lat: candidate.lat, lng: candidate.lng });
                      setDestQuery(candidate.label);
                      setMapCenter({ lat: candidate.lat, lng: candidate.lng });
                      setFitVersion((v) => v + 1);
                      setGeoMessage(null);
                    }}
                    onClear={() => {
                      setDestination(null);
                      setGeoMessage(null);
                    }}
                    onStatusMessage={setGeoMessage}
                  />
                </div>

                {geoMessage && (
                  <p role="status" className="text-[11px] text-[var(--sr-safe)]">
                    {geoMessage}
                  </p>
                )}

                {/* Travel Mode Selector */}
                <div className="pt-1">
                  <span className="mb-1.5 block text-xs font-medium text-[#4B4F58]">
                    Travel Mode
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EFE9DF] p-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setTravelMode("walk")}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium transition ${
                        travelMode === "walk"
                          ? "bg-[var(--sr-card)] text-[#14161B] dark:text-[var(--sr-ink)] shadow-2xs"
                          : "text-[#4B4F58] hover:text-[#14161B] dark:text-[var(--sr-secondary)] dark:hover:text-[var(--sr-ink)]"
                      }`}
                    >
                      <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
                      Walking
                    </button>
                    <button
                      type="button"
                      onClick={() => setTravelMode("two_wheeler")}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium transition ${
                        travelMode === "two_wheeler"
                          ? "bg-[var(--sr-card)] text-[#14161B] dark:text-[var(--sr-ink)] shadow-2xs"
                          : "text-[#4B4F58] hover:text-[#14161B] dark:text-[var(--sr-secondary)] dark:hover:text-[var(--sr-ink)]"
                      }`}
                    >
                      <Bike className="h-3.5 w-3.5" aria-hidden="true" />
                      Two-Wheeler
                    </button>
                    <button
                      type="button"
                      onClick={() => setTravelMode("drive")}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium transition ${
                        travelMode === "drive"
                          ? "bg-[var(--sr-card)] text-[#14161B] dark:text-[var(--sr-ink)] shadow-2xs"
                          : "text-[#4B4F58] hover:text-[#14161B] dark:text-[var(--sr-secondary)] dark:hover:text-[var(--sr-ink)]"
                      }`}
                    >
                      <Car className="h-3.5 w-3.5" aria-hidden="true" />
                      Driving
                    </button>
                  </div>
                </div>

                {/* Context & Preference Controls */}
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-[#4B4F58]">
                      Departure Context
                    </span>
                    <div className="grid grid-cols-2 rounded-xl bg-[#EFE9DF] p-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDepartureContext("daytime")}
                        className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium ${
                          departureContext === "daytime"
                            ? "bg-[var(--sr-card)] text-[#14161B] dark:text-[var(--sr-ink)] shadow-2xs"
                            : "text-[#4B4F58] dark:text-[var(--sr-secondary)]"
                        }`}
                      >
                        <Sun className="h-3 w-3" aria-hidden="true" /> Day
                      </button>
                      <button
                        type="button"
                        onClick={() => setDepartureContext("nighttime")}
                        className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium ${
                          departureContext === "nighttime"
                            ? "bg-[#14161B] text-white shadow-2xs"
                            : "text-[#4B4F58]"
                        }`}
                      >
                        <Moon className="h-3 w-3" aria-hidden="true" /> Night
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-1">
                      <label
                        htmlFor="route-pref"
                        className="block text-xs font-medium text-[#4B4F58]"
                      >
                        Route Priority
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setPreference("safest");
                          if (planResult && !planLoading) {
                            void handlePlanRoutes("safest");
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                          preference === "safest"
                            ? "border-[#14161B] bg-[#14161B] text-[#F6B51E]"
                            : "border-[#0F766E]/30 bg-[#E6F4F1] text-[#0F766E] hover:bg-[#0F766E] hover:text-white"
                        }`}
                      >
                        <Shield className="h-2.5 w-2.5" aria-hidden="true" />
                        {preference === "safest" ? "Safest active" : "Use Safest"}
                      </button>
                    </div>
                    <select
                      id="route-pref"
                      value={preference}
                      onChange={(e) => {
                        const nextPref = e.target.value as RoutePreference;
                        setPreference(nextPref);
                        if (planResult && !planLoading) {
                          void handlePlanRoutes(nextPref);
                        }
                      }}
                      className={`h-9 w-full rounded-xl border px-2.5 text-xs transition focus:outline-none ${
                        preference === "safest"
                          ? "border-[#0F766E] bg-[#E6F4F1]/60 font-semibold text-[#14161B]"
                          : "border-[#14161B]/14 bg-[#F8F5EE]/50 text-[#14161B]"
                      }`}
                    >
                      <option value="safest">Safest</option>
                      <option value="balanced">Balanced</option>
                      <option value="lower_exposure">Lower modeled exposure</option>
                      <option value="fastest">Fastest</option>
                    </select>
                  </div>
                </div>

                {preference === "safest" && (
                  <p className="rounded-xl border border-[#0F766E]/20 bg-[#E6F4F1]/65 px-3 py-2 text-[11px] leading-snug text-[#14161B]">
                    Prioritizes the lowest modeled safety exposure using community reports, mapped
                    sidewalks, and lighting (time breaks close ties). Not a guarantee of safety.
                  </p>
                )}

                {mode === "live" && (
                  <label className="flex items-center gap-2 pt-0.5 text-[11px] text-[#4B4F58]">
                    <input
                      type="checkbox"
                      checked={includeDemoInLive}
                      onChange={(e) => setIncludeDemoInLive(e.target.checked)}
                      className="rounded border-[#14161B]/25"
                    />
                    Include synthetic demo reports in scoring (optional)
                  </label>
                )}

                <button
                  type="button"
                  onClick={() => void handlePlanRoutes()}
                  disabled={planLoading}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#14161B] text-sm font-medium text-white shadow-[0_8px_20px_-14px_rgba(20,22,27,0.65)] transition hover:bg-[#242730] active:scale-[0.98] disabled:opacity-60"
                >
                  <Compass className="h-4 w-4 text-[#F6B51E]" aria-hidden="true" />
                  {planLoading
                    ? "Evaluating routes..."
                    : `Compare ${TRAVEL_MODE_LABELS[travelMode]} Routes`}
                </button>
              </div>

              {/* Error State */}
              {planError && (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{planError}</span>
                  </div>
                  {mode === "live" && (
                    <button
                      type="button"
                      onClick={() => switchMode("demo")}
                      className="rounded-lg border border-amber-400 bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-950"
                    >
                      Switch to Demonstration Mode
                    </button>
                  )}
                </div>
              )}

              {/* Loading Skeleton */}
              {planLoading && (
                <div className="space-y-2.5" aria-live="polite">
                  <div className="h-28 animate-pulse rounded-2xl bg-[var(--sr-raised)]/80" />
                  <div className="h-28 animate-pulse rounded-2xl bg-[var(--sr-raised)]/80" />
                </div>
              )}

              {/* Route Candidates */}
              {planResult && !planLoading && (
                <div className="space-y-3" aria-live="polite">
                  {planResult.providerNotice && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950">
                      {planResult.providerNotice}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[var(--sr-secondary)]">
                    <span>
                      Provider:{" "}
                      <strong>{PROVIDER_DISPLAY_NAMES[planResult.providerUsed]}</strong>
                      {planResult.cached ? " (cached)" : ""}
                    </span>
                    <span>
                      OSM lighting:{" "}
                      <strong>
                        {planResult.enrichmentStatus.osmLighting === "ok"
                          ? "Retrieved"
                          : planResult.enrichmentStatus.osmLighting === "synthetic_demo"
                            ? "Synthetic demo"
                            : "Unknown / unavailable"}
                      </strong>
                    </span>
                  </div>

                  {planResult.providerUsed === "google-routes" && (
                    <p className="text-[10px] text-[var(--sr-muted)]">
                      Routing data © Google. Display of Google routing data does not imply
                      endorsement by Google.
                    </p>
                  )}

                  {planResult.preference === "safest" &&
                    planResult.safestRecommendation &&
                    planResult.routes[0] && (
                      <section
                        aria-label="Safest route recommendation"
                        className={`space-y-2 rounded-2xl border p-4 text-xs shadow-[0_6px_18px_-14px_rgba(20,22,27,0.22)] ${
                          planResult.safestRecommendation.hasInsufficientData
                            ? "border-[#9A6400]/30 bg-[#FDEFC8]/65 text-[#14161B]"
                            : "border-[#0F766E]/30 bg-[#E6F4F1]/80 text-[#14161B]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#14161B]">
                            <Shield className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                            {planResult.safestRecommendation.label} · Lowest modeled exposure
                          </span>
                          <span className="rounded-lg bg-[var(--sr-panel)]/90 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--sr-ink)]">
                            Exposure {planResult.routes[0].evaluation.exposureIndex}/100 ·{" "}
                            {planResult.routes[0].evaluation.coveragePercent}% coverage
                          </span>
                        </div>

                        <p className="font-medium tabular-nums text-[#14161B]">
                          Recommended #{planResult.routes[0].rank}:{" "}
                          {Math.round(planResult.routes[0].durationSeconds / 60)} min ·{" "}
                          {(planResult.routes[0].distanceMeters / 1000).toFixed(2)} km (
                          {TRAVEL_MODE_LABELS[planResult.routes[0].travelMode]})
                        </p>

                        <p className="leading-relaxed text-[#4B4F58]">
                          <strong className="font-medium text-[#14161B]">Why selected:</strong>{" "}
                          {planResult.safestRecommendation.reason}
                        </p>

                        {planResult.safestRecommendation.uncertaintyDisclosure && (
                          <div className="flex items-start gap-2 rounded-xl border border-[#9A6400]/25 bg-[var(--sr-panel)]/80 p-2.5 text-[11px] text-[var(--sr-secondary)]">
                            <AlertTriangle
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9A6400]"
                              aria-hidden="true"
                            />
                            <span>{planResult.safestRecommendation.uncertaintyDisclosure}</span>
                          </div>
                        )}
                      </section>
                    )}

                  {planResult.routes.map((route) => {
                    const isSelected = selectedRoute?.id === route.id;
                    const isExpanded = expandedRouteId === route.id;
                    const isSafestRecommended =
                      planResult.preference === "safest" && route.rank === 1;

                    return (
                      <article
                        key={route.id}
                        className={`rounded-2xl border bg-[var(--sr-card)] transition ${
                          isSafestRecommended && isSelected
                            ? "border-[#0F766E] shadow-[0_12px_28px_-18px_rgba(15,118,110,0.4)] ring-1 ring-[#0F766E]/35"
                            : isSafestRecommended
                              ? "border-[#0F766E]/55 shadow-xs"
                              : isSelected
                                ? "border-[#14161B] shadow-[0_12px_28px_-18px_rgba(20,22,27,0.3)]"
                                : "border-[#14161B]/[0.09] hover:border-[#14161B]/25"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRouteId(route.id);
                            setExpandedRouteId(route.id);
                          }}
                          className="w-full p-4 text-left"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${exposureBadgeClasses(
                                    route.evaluation.exposureTier
                                  )}`}
                                >
                                  <Shield className="h-3 w-3" aria-hidden="true" />
                                  #{route.rank} · {route.evaluation.exposureLabel}
                                </span>
                                {isSafestRecommended && (
                                  <span className="inline-flex items-center rounded-full border border-[#0F766E]/25 bg-[#E6F4F1] px-2 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                                    Safest available option
                                  </span>
                                )}
                              </div>
                              <p className="font-sr-display mt-2 text-lg font-medium tabular-nums tracking-[-0.02em] text-[#14161B]">
                                {TRAVEL_MODE_LABELS[route.travelMode]} ·{" "}
                                {Math.round(route.durationSeconds / 60)} min ·{" "}
                                {(route.distanceMeters / 1000).toFixed(2)} km
                              </p>
                              <p className="text-[11px] tabular-nums text-[#686C75]">
                                {formatSpeedKmh(route.distanceMeters, route.durationSeconds)} ·{" "}
                                {PROVIDER_DISPLAY_NAMES[route.provider]}
                              </p>
                            </div>

                            <div className="text-right text-[11px]">
                              <span className="inline-block rounded-lg bg-[#F8F5EE] dark:bg-[var(--sr-panel)] px-2 py-0.5 font-mono font-medium tabular-nums text-[#14161B] dark:text-[var(--sr-ink)]">
                                {route.evaluation.coveragePercent}% coverage
                              </span>
                              <p className="mt-1 tabular-nums text-[#686C75]">
                                {route.evaluation.nearbyActiveReportCount} nearby report(s)
                              </p>
                            </div>
                          </div>

                          <p className="mt-2.5 text-xs leading-relaxed text-[#4B4F58]">
                            {route.tradeOffSummary}
                          </p>
                        </button>

                        <div className="flex items-center justify-between border-t border-[#14161B]/[0.07] px-4 py-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRouteId((prev) =>
                                prev === route.id ? null : route.id
                              )
                            }
                            className="inline-flex items-center gap-1 font-medium text-[#0F766E] hover:underline"
                          >
                            {isExpanded ? (
                              <>
                                Hide explanation <ChevronUp className="h-3.5 w-3.5" />
                              </>
                            ) : (
                              <>
                                Explain estimate &amp; steps <ChevronDown className="h-3.5 w-3.5" />
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRouteId(route.id);
                              setActiveTab("journey");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#14161B] px-3 py-1.5 text-[11px] font-medium text-white transition hover:bg-[#242730]"
                          >
                            <Navigation className="h-3 w-3 text-[#F6B51E]" aria-hidden="true" />
                            Start Journey
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="space-y-3 border-t border-[#14161B]/[0.07] dark:border-[var(--sr-line)] bg-[#F8F5EE]/75 dark:bg-[var(--sr-panel)]/75 p-4 text-xs">
                            <div className="grid grid-cols-2 gap-2.5">
                              <div className="rounded-xl border border-[#14161B]/[0.08] dark:border-[var(--sr-line)] bg-[var(--sr-card)] p-3">
                                <p className="text-[11px] font-medium text-[#686C75]">
                                  Modeled Exposure Index
                                </p>
                                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#14161B]">
                                  {route.evaluation.exposureIndex} / 100
                                </p>
                                <p className="text-[10px] text-[#686C75]">
                                  Lower = less modeled exposure (heuristic)
                                </p>
                              </div>
                              <div className="rounded-xl border border-[#14161B]/[0.08] dark:border-[var(--sr-line)] bg-[var(--sr-card)] p-3">
                                <p className="text-[11px] font-medium text-[#686C75]">
                                  Data Coverage
                                </p>
                                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#14161B]">
                                  {route.evaluation.coveragePercent}%
                                </p>
                                <p className="text-[10px] tabular-nums text-[#686C75]">
                                  Infra {route.evaluation.infrastructureCoveragePercent}% · Lit{" "}
                                  {route.evaluation.lightingCoveragePercent}%
                                </p>
                              </div>
                            </div>

                            {/* Reasons */}
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-semibold text-[var(--sr-ink)]">
                                Contributing Factors
                              </p>
                              {route.evaluation.reasons.map((reason, rIdx) => (
                                <div
                                  key={`${reason.code}-${rIdx}`}
                                  className={`flex items-start gap-2 rounded-lg border p-2 text-[11px] ${
                                    reason.severity === "warning"
                                      ? "border-rose-200 bg-rose-50 text-rose-900"
                                      : reason.severity === "caution"
                                        ? "border-amber-200 bg-amber-50 text-amber-950"
                                        : "border-[var(--sr-line)] bg-[var(--sr-card)] text-[var(--sr-secondary)]"
                                  }`}
                                >
                                  {reason.severity === "info" ? (
                                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                                  ) : (
                                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                                  )}
                                  <span>{reason.message}</span>
                                </div>
                              ))}
                            </div>

                            {/* Infrastructure Breakdown */}
                            <div className="rounded-xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-2.5 text-[11px] text-[var(--sr-secondary)]">
                              <p className="font-semibold text-[var(--sr-ink)]">
                                Retrieved Street Evidence
                              </p>
                              <p className="mt-1">
                                Pedestrian ways / sidewalks:{" "}
                                {route.evaluation.sidewalkPresentMeters}m · Roads without mapped
                                sidewalk: {route.evaluation.noSidewalkMeters}m
                              </p>
                              <p>
                                Lit confirmed: {route.evaluation.litConfirmedMeters}m · Unlit:{" "}
                                {route.evaluation.unlitConfirmedMeters}m · Unknown lighting:{" "}
                                {route.evaluation.unknownLightingMeters}m
                              </p>
                            </div>

                            {/* Steps */}
                            {route.steps.length > 0 && (
                              <div>
                                <p className="mb-1 text-[11px] font-semibold text-[var(--sr-ink)]">
                                  {route.isDemo
                                    ? "Synthetic Demo Segments (Not Real Navigation)"
                                    : `Provider ${TRAVEL_MODE_LABELS[route.travelMode]} Directions`}
                                </p>
                                <ol className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-2.5 text-[11px] text-[var(--sr-secondary)]">
                                  {route.steps.map((s, sIdx) => (
                                    <li key={sIdx} className="flex justify-between gap-2">
                                      <span>
                                        {sIdx + 1}. {s.instruction}
                                      </span>
                                      <span className="shrink-0 font-mono text-[var(--sr-muted)]">
                                        {s.distanceMeters}m
                                      </span>
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            )}

                            <p className="text-[10px] text-[var(--sr-muted)]">
                              {route.geometrySourceLabel} · {route.evaluation.disclaimer}
                            </p>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === "reports" && (
            <ReportsPanel
              user={user}
              mode={mode}
              reports={reports}
              loading={reportsLoading}
              reportPin={reportPin}
              isPickingPin={pickTarget === "report"}
              filterCategory={filterCategory}
              filterStatus={filterStatus}
              filterSource={filterSource}
              onChangeFilterCategory={setFilterCategory}
              onChangeFilterStatus={setFilterStatus}
              onChangeFilterSource={setFilterSource}
              onStartPickPin={() =>
                setPickTarget((prev) => (prev === "report" ? "none" : "report"))
              }
              onFocusReport={(coords) => {
                setMapCenter(coords);
                setFitVersion((v) => v + 1);
              }}
              onReportCreated={async () => {
                await loadReports();
                if (planResult) await handlePlanRoutes();
              }}
              onConfirmReport={handleConfirmReport}
              onResolveReport={handleResolveReport}
              onDeleteReport={handleDeleteReport}
            />
          )}

          {activeTab === "journey" && (
            <JourneyPanel
              user={user}
              mode={mode}
              origin={origin}
              destination={destination}
              originLabel={originQuery}
              destinationLabel={destQuery}
              selectedRoute={selectedRoute}
              onLiveLocationChange={setLiveLocation}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
