"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Shield,
} from "lucide-react";
import type { LatLng, PlannedRouteCandidate } from "@/components/planner/types";

const SafeRouteMap = dynamic(() => import("@/components/map/SafeRouteMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-slate-900 text-xs text-slate-300">
      Loading shared route map...
    </div>
  ),
});

interface SharedJourneyData {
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
  shareExpiresAt: string;
  routeSummary: {
    routeId?: string;
    provider?: string;
    distanceMeters?: number;
    durationSeconds?: number;
    exposureTier?: string;
    coveragePercent?: number;
    geometry?: LatLng[];
  } | null;
  locationFreshness: {
    isStale: boolean;
    ageMinutes: number | null;
    label: string;
  };
  locations: Array<{
    lat: number;
    lng: number;
    accuracyMeters: number | null;
    capturedAt: string;
  }>;
}

export function SharedJourneyView({ token }: { token: string }) {
  const [data, setData] = useState<SharedJourneyData | null>(null);
  const [errorState, setErrorState] = useState<{ code: string; message: string } | null>(
    null
  );
  const [loading, setLoading] = useState(true);

  const fetchShared = useCallback(async () => {
    try {
      const res = await fetch(`/api/shared/journeys/${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        sharedJourney?: SharedJourneyData;
        error?: { code: string; message: string };
      };
      if (!res.ok || !json.sharedJourney) {
        setErrorState({
          code: json.error?.code ?? "UNAVAILABLE",
          message: json.error?.message ?? "Shared journey is unavailable.",
        });
        setData(null);
        return;
      }
      setErrorState(null);
      setData(json.sharedJourney);
    } catch {
      setErrorState({
        code: "NETWORK_ERROR",
        message: "Unable to connect to SafeRoute right now.",
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    const poll = () => {
      fetch(`/api/shared/journeys/${encodeURIComponent(token)}`, { cache: "no-store" })
        .then(async (res) => {
          const json = (await res.json()) as {
            sharedJourney?: SharedJourneyData;
            error?: { code: string; message: string };
          };
          if (!active) return;
          if (!res.ok || !json.sharedJourney) {
            setErrorState({
              code: json.error?.code ?? "UNAVAILABLE",
              message: json.error?.message ?? "Shared journey is unavailable.",
            });
            setData(null);
          } else {
            setErrorState(null);
            setData(json.sharedJourney);
          }
        })
        .catch(() => {
          if (active) {
            setErrorState({
              code: "NETWORK_ERROR",
              message: "Unable to connect to SafeRoute right now.",
            });
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    poll();
    const timer = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [token]);

  const mapRoutes = useMemo<PlannedRouteCandidate[]>(() => {
    const geom = data?.routeSummary?.geometry;
    if (!data || !geom || geom.length < 2) return [];
    return [
      {
        id: data.routeSummary?.routeId || "shared-route",
        provider: "valhalla",
        travelMode: "walk",
        isDemo: data.isDemo,
        distanceMeters: data.routeSummary?.distanceMeters ?? 0,
        durationSeconds: data.routeSummary?.durationSeconds ?? 0,
        coordinates: geom,
        steps: [],
        geometrySourceLabel: "Shared Route Summary",
        attribution: "© OpenStreetMap contributors",
        rank: 1,
        tradeOffSummary: "",
        evaluation: {
          exposureIndex: 25,
          relativeEstimate: 75,
          exposureTier: "LOWER_EXPOSURE",
          exposureLabel: data.routeSummary?.exposureTier ?? "Shared route",
          coveragePercent: data.routeSummary?.coveragePercent ?? 0,
          infrastructureCoveragePercent: 0,
          lightingCoveragePercent: 0,
          coverageLabel: "Partial coverage",
          nearbyActiveReportCount: 0,
          nearbyReportIds: [],
          litConfirmedMeters: 0,
          unlitConfirmedMeters: 0,
          unknownLightingMeters: 0,
          sidewalkPresentMeters: 0,
          noSidewalkMeters: 0,
          reasons: [],
          segments: [],
          disclaimer: "",
        },
      },
    ];
  }, [data]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm text-slate-600">
        Loading shared journey status...
      </div>
    );
  }

  if (errorState || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <Shield className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-bold text-slate-900">
            Shared Journey Unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {errorState?.message || "This shared journey link cannot be accessed."}
          </p>
          <p className="mt-4 text-xs text-slate-500">
            Error code: <code className="font-mono">{errorState?.code}</code>
          </p>
        </div>
      </div>
    );
  }

  const latestLoc = data.locations[0] ?? null;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      {/* Status Banner */}
      {data.status === "SOS" && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-rose-600 bg-rose-600 p-5 text-white shadow-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <AlertOctagon className="h-6 w-6 shrink-0" aria-hidden="true" />
              <div>
                <h1 className="text-lg font-bold">SOS ALERT ACTIVE</h1>
                <p className="text-xs text-rose-100">
                  Triggered at{" "}
                  {data.sosTriggeredAt
                    ? new Date(data.sosTriggeredAt).toLocaleString()
                    : "unknown time"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void fetchShared()}
              className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-rose-700"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh Now
            </button>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-rose-50">
            The journey owner manually triggered an SOS alert on this shared link. SafeRoute does{" "}
            <strong>not</strong> automatically dispatch emergency services. Try contacting them
            directly or contact local emergency responders if appropriate.
          </p>
        </div>
      )}

      {data.status === "OVERDUE" && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <div className="flex items-center gap-2 font-bold text-amber-900">
            <AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden="true" />
            Check-In Overdue
          </div>
          <p className="mt-1 text-xs">
            Expected arrival was{" "}
            {new Date(data.expectedArrivalAt).toLocaleString()}. No safe completion has been
            recorded yet.
          </p>
        </div>
      )}

      {data.status === "COMPLETED_SAFE" && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
          <div className="flex items-center gap-2 font-bold text-emerald-900">
            <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            Marked Arrived Safely
          </div>
          <p className="mt-1 text-xs">
            Completed at {data.endedAt ? new Date(data.endedAt).toLocaleString() : "—"}.
          </p>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Map */}
        <div className="h-[360px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-7 lg:h-[460px]">
          <SafeRouteMap
            center={
              latestLoc
                ? { lat: latestLoc.lat, lng: latestLoc.lng }
                : { lat: data.originLat, lng: data.originLng }
            }
            origin={{ lat: data.originLat, lng: data.originLng }}
            destination={{ lat: data.destLat, lng: data.destLng }}
            reportPin={null}
            liveLocation={latestLoc ? { lat: latestLoc.lat, lng: latestLoc.lng } : null}
            routes={mapRoutes}
            selectedRouteId={mapRoutes[0]?.id ?? null}
            reports={[]}
            pickTarget="none"
            onMapClick={() => {}}
          />
        </div>

        {/* Read-only details */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-bold text-white">
                Status: {data.status}
              </span>
              <button
                type="button"
                onClick={() => void fetchShared()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Refresh
              </button>
            </div>

            {data.isDemo && (
              <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                Demonstration Mode Journey (Synthetic Data)
              </p>
            )}

            <dl className="mt-4 space-y-2.5 text-xs">
              <div>
                <dt className="font-semibold text-slate-500">Origin → Destination</dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                  {data.originLabel} → {data.destinationLabel}
                </dd>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="font-semibold text-slate-500">Started</dt>
                  <dd className="mt-0.5 text-slate-800">
                    {new Date(data.startedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">Expected Arrival</dt>
                  <dd className="mt-0.5 text-slate-800">
                    {new Date(data.expectedArrivalAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </dd>
                </div>
              </div>
              <div>
                <dt className="font-semibold text-slate-500">Last Owner Check-In</dt>
                <dd className="mt-0.5 text-slate-800">
                  {data.lastCheckInAt
                    ? new Date(data.lastCheckInAt).toLocaleString()
                    : "No check-ins recorded"}
                </dd>
              </div>
            </dl>
          </div>

          <div
            className={`rounded-2xl border p-4 text-xs ${
              data.locationFreshness.isStale
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-teal-200 bg-teal-50 text-teal-950"
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              <Clock className="h-4 w-4" aria-hidden="true" />
              Location Freshness
            </div>
            <p className="mt-1 font-medium">{data.locationFreshness.label}</p>
            {latestLoc?.accuracyMeters !== null && latestLoc?.accuracyMeters !== undefined && (
              <p className="mt-1 text-[11px] opacity-80">
                Reported browser accuracy: ±{Math.round(latestLoc.accuracyMeters)}m
              </p>
            )}
            <p className="mt-2 text-[11px] opacity-85">
              Note: Browser background throttling, screen locks, or offline zones can delay or
              interrupt live updates.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-[11px] leading-relaxed text-slate-600">
            <strong>Privacy Notice:</strong> This read-only view exposes only journey status and
            shared coordinates—never the owner&apos;s email, account ID, or other journeys. Link
            expires {new Date(data.shareExpiresAt).toLocaleString()}.
          </div>
        </div>
      </div>
    </div>
  );
}
