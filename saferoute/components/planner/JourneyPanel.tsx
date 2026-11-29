"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Copy,
  LocateFixed,
  PhoneCall,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldOff,
  StopCircle,
} from "lucide-react";
import type { AuthUser } from "@/components/AuthContext";
import type { JourneySummary, LatLng, PlannedRouteCandidate } from "./types";

interface JourneyPanelProps {
  user: AuthUser | null;
  mode: "live" | "demo";
  origin: LatLng | null;
  destination: LatLng | null;
  originLabel: string;
  destinationLabel: string;
  selectedRoute: PlannedRouteCandidate | null;
  onLiveLocationChange?: (coords: LatLng | null) => void;
}

const STATUS_BADGE_MAP: Record<JourneySummary["status"], string> = {
  ACTIVE: "bg-teal-100 text-teal-900 border-teal-300",
  OVERDUE: "bg-amber-100 text-amber-950 border-amber-300",
  SOS: "bg-rose-600 text-white border-rose-700",
  COMPLETED_SAFE: "bg-emerald-100 text-emerald-900 border-emerald-300",
  CANCELLED: "bg-slate-100 text-slate-700 border-slate-300",
  REVOKED: "bg-slate-200 text-slate-800 border-slate-300",
  EXPIRED: "bg-slate-100 text-slate-600 border-slate-300",
};

export function JourneyPanel({
  user,
  mode,
  origin,
  destination,
  originLabel,
  destinationLabel,
  selectedRoute,
  onLiveLocationChange,
}: JourneyPanelProps) {
  const [journeys, setJourneys] = useState<JourneySummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [shareUrlsById, setShareUrlsById] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sosConfirmJourneyId, setSosConfirmJourneyId] = useState<string | null>(null);

  const [freeFormOrigin, setFreeFormOrigin] = useState("Current area");
  const [freeFormDest, setFreeFormDest] = useState("Destination");
  const [expectedMins, setExpectedMins] = useState(30);

  const [liveSharingJourneyId, setLiveSharingJourneyId] = useState<string | null>(null);
  const [locationStatusMsg, setLocationStatusMsg] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastPingMsRef = useRef<number>(0);

  const [emergencyNumber, setEmergencyNumber] = useState(
    process.env.NEXT_PUBLIC_DEFAULT_EMERGENCY_NUMBER || "112"
  );
  const [feedback, setFeedback] = useState<{ type: "error" | "ok"; text: string } | null>(null);

  async function loadMyJourneys() {
    if (!user) return;
    setLoading(true);
    try {
      const res = await fetch("/api/journeys/mine", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { journeys: JourneySummary[] };
        setJourneys(data.journeys);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    fetch("/api/journeys/mine", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { journeys: JourneySummary[] } | null) => {
        if (active && data) setJourneys(data.journeys);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Cleanup geolocation watch on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  function stopLiveLocation() {
    if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
    setLiveSharingJourneyId(null);
    setLocationStatusMsg("Live location updates stopped.");
    onLiveLocationChange?.(null);
  }

  function startLiveLocation(journeyId: string) {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationStatusMsg("Browser geolocation is not supported on this device.");
      return;
    }
    stopLiveLocation();
    setLiveSharingJourneyId(journeyId);
    setLocationStatusMsg("Requesting browser location permission...");

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        onLiveLocationChange?.(coords);

        const nowMs = Date.now();
        if (nowMs - lastPingMsRef.current < 12000 && lastPingMsRef.current !== 0) {
          return;
        }
        lastPingMsRef.current = nowMs;

        try {
          const res = await fetch(`/api/journeys/${journeyId}/location`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              lat: coords.lat,
              lng: coords.lng,
              accuracyMeters: pos.coords.accuracy ?? null,
              capturedAt: new Date(pos.timestamp).toISOString(),
            }),
          });
          if (res.ok) {
            setLocationStatusMsg(
              `Location ping sent (±${Math.round(pos.coords.accuracy || 0)}m).`
            );
            void loadMyJourneys();
          }
        } catch {
          setLocationStatusMsg("Connectivity issue sending location ping.");
        }
      },
      (err) => {
        setLocationStatusMsg(`Location error: ${err.message}`);
        stopLiveLocation();
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  }

  async function handleStartJourney(useSelectedRoute: boolean) {
    setFeedback(null);
    const jOrigin = origin ?? { lat: 18.5152, lng: 73.8424 };
    const jDest = destination ?? { lat: 18.5285, lng: 73.8742 };

    const payload =
      useSelectedRoute && selectedRoute
        ? {
            originLabel: originLabel || "Selected Origin",
            destinationLabel: destinationLabel || "Selected Destination",
            origin: jOrigin,
            destination: jDest,
            isFreeForm: false,
            isDemo: mode === "demo" || selectedRoute.isDemo,
            expectedDurationMinutes: Math.max(
              10,
              Math.ceil(selectedRoute.durationSeconds / 60) + 10
            ),
            routeSummary: {
              routeId: selectedRoute.id,
              provider: selectedRoute.provider,
              distanceMeters: selectedRoute.distanceMeters,
              durationSeconds: selectedRoute.durationSeconds,
              exposureTier: selectedRoute.evaluation.exposureLabel,
              coveragePercent: selectedRoute.evaluation.coveragePercent,
              geometry: selectedRoute.coordinates.slice(0, 800),
            },
          }
        : {
            originLabel: freeFormOrigin.trim() || "Free-form Start",
            destinationLabel: freeFormDest.trim() || "Free-form Destination",
            origin: jOrigin,
            destination: jDest,
            isFreeForm: true,
            isDemo: mode === "demo",
            expectedDurationMinutes: expectedMins,
            routeSummary: null,
          };

    try {
      const res = await fetch("/api/journeys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        journey?: JourneySummary;
        shareToken?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.journey || !data.shareToken) {
        setFeedback({ type: "error", text: data.error?.message || "Could not start journey." });
        return;
      }

      const shareUrl = `${window.location.origin}/share/${data.shareToken}`;
      setShareUrlsById((prev) => ({ ...prev, [data.journey!.id]: shareUrl }));
      setFeedback({
        type: "ok",
        text: "Journey started. Copy and send the share link directly to a trusted person — SafeRoute does not send SMS or emails automatically.",
      });
      await loadMyJourneys();
    } catch {
      setFeedback({ type: "error", text: "Network error starting journey." });
    }
  }

  async function handleAction(
    journeyId: string,
    endpoint: string,
    body?: Record<string, unknown>,
    method: "POST" | "PATCH" = "POST"
  ) {
    setFeedback(null);
    try {
      const res = await fetch(`/api/journeys/${journeyId}/${endpoint}`.replace(/\/$/, ""), {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: { message?: string } };
        setFeedback({ type: "error", text: err.error?.message || "Action failed." });
        return;
      }
      if (endpoint === "end" || endpoint === "revoke-share") {
        if (liveSharingJourneyId === journeyId) stopLiveLocation();
      }
      setSosConfirmJourneyId(null);
      await loadMyJourneys();
    } catch {
      setFeedback({ type: "error", text: "Network error updating journey." });
    }
  }

  async function handleRegenerateShare(journeyId: string) {
    const res = await fetch(`/api/journeys/${journeyId}/share`, { method: "POST" });
    if (res.ok) {
      const data = (await res.json()) as { shareToken: string };
      const shareUrl = `${window.location.origin}/share/${data.shareToken}`;
      setShareUrlsById((prev) => ({ ...prev, [journeyId]: shareUrl }));
      setFeedback({
        type: "ok",
        text: "New share link created (previous token revoked).",
      });
    }
  }

  async function copyShareLink(journeyId: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(journeyId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setFeedback({ type: "error", text: "Clipboard copy blocked. Copy URL manually." });
    }
  }

  async function nativeShare(journeyId: string, url: string) {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "SafeRoute Journey Status",
          text: "Follow my SafeRoute check-in status (read-only link):",
          url,
        });
        return;
      } catch {
        // User cancelled or unsupported fallback
      }
    }
    await copyShareLink(journeyId, url);
  }

  if (!user) {
    return (
      <div className="space-y-3 rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-panel)] p-5 text-center">
        <h2 className="text-sm font-bold text-[var(--sr-ink)]">Sign in to share a journey</h2>
        <p className="text-xs leading-relaxed text-[var(--sr-secondary)]">
          Creating revocable trusted-contact links, check-ins, and SOS states requires an
          authenticated SafeRoute account.
        </p>
        <Link
          href="/auth?next=/planner"
          className="inline-block rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
        >
          Sign in / Create account
        </Link>
      </div>
    );
  }

  const activeJourney = journeys.find(
    (j) => j.status === "ACTIVE" || j.status === "OVERDUE" || j.status === "SOS"
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] leading-relaxed text-rose-950">
        <strong className="inline-flex items-center gap-1 font-semibold text-rose-900">
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          Emergency Services Limitation:
        </strong>{" "}
        SafeRoute SOS alerts viewers of your shared link—it does <strong>not</strong> automatically
        contact police or emergency dispatch. Browser background throttling can also pause timers
        and GPS updates. Contact local emergency services directly if you are in danger.
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor="local-sos-num" className="font-semibold text-rose-900">
            Local dial shortcut:
          </label>
          <input
            id="local-sos-num"
            type="tel"
            value={emergencyNumber}
            onChange={(e) => setEmergencyNumber(e.target.value)}
            className="w-20 rounded border border-rose-300 bg-white px-2 py-0.5 font-mono text-xs text-slate-900"
          />
          <a
            href={`tel:${emergencyNumber.replace(/[^0-9+*#]/g, "")}`}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-800"
          >
            <PhoneCall className="h-3 w-3" aria-hidden="true" />
            Call {emergencyNumber}
          </a>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`rounded-xl border p-2.5 text-xs ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-teal-200 bg-teal-50 text-teal-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Start Journey Controls */}
      {!activeJourney && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-bold text-slate-900">Start a Shared Journey</h2>

          {selectedRoute && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs">
              <p className="font-semibold text-teal-950">
                Using Selected Route ({selectedRoute.evaluation.exposureLabel})
              </p>
              <p className="mt-0.5 text-teal-900">
                {(selectedRoute.distanceMeters / 1000).toFixed(2)} km · ~
                {Math.round(selectedRoute.durationSeconds / 60)} min
              </p>
              <button
                type="button"
                onClick={() => void handleStartJourney(true)}
                className="mt-2.5 w-full rounded-xl bg-teal-600 py-2 font-semibold text-white hover:bg-teal-700"
              >
                Start Journey with Selected Route
              </button>
            </div>
          )}

          <div className="space-y-2 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-700">
              Or Start Free-Form Journey (Check-In Only)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                aria-label="Free-form start label"
                value={freeFormOrigin}
                onChange={(e) => setFreeFormOrigin(e.target.value)}
                placeholder="Starting area"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                aria-label="Free-form destination label"
                value={freeFormDest}
                onChange={(e) => setFreeFormDest(e.target.value)}
                placeholder="Destination"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="ff-mins" className="text-xs text-slate-600">
                Expected duration:
              </label>
              <select
                id="ff-mins"
                value={expectedMins}
                onChange={(e) => setExpectedMins(Number(e.target.value))}
                className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
              >
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
                <option value={90}>90 min</option>
              </select>
              <button
                type="button"
                onClick={() => void handleStartJourney(false)}
                className="ml-auto rounded-xl border border-slate-900 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Start Free-Form
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Journey Control Card */}
      {activeJourney && (
        <div
          className={`space-y-3 rounded-2xl border-2 p-4 shadow-sm ${
            activeJourney.status === "SOS"
              ? "border-rose-500 bg-rose-50/70"
              : "border-teal-500 bg-white"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                STATUS_BADGE_MAP[activeJourney.status]
              }`}
            >
              {activeJourney.status}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-600">
              <Clock className="h-3 w-3" aria-hidden="true" />
              ETA {new Date(activeJourney.expectedArrivalAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          </div>

          <div className="text-xs">
            <p className="font-semibold text-slate-900">
              {activeJourney.originLabel} → {activeJourney.destinationLabel}
            </p>
            <p className="text-[11px] text-slate-500">
              {activeJourney.isFreeForm ? "Free-form check-in journey" : "Route-linked journey"}
              {activeJourney.isDemo ? " · Demonstration mode" : ""}
            </p>
          </div>

          {/* Share Link Box */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <p className="font-semibold text-slate-800">Trusted-Contact Read-Only Link</p>
            {shareUrlsById[activeJourney.id] ? (
              <>
                <input
                  type="text"
                  readOnly
                  aria-label="Shared journey URL"
                  value={shareUrlsById[activeJourney.id]}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800"
                />
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void copyShareLink(activeJourney.id, shareUrlsById[activeJourney.id]!)
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    {copiedId === activeJourney.id ? "Copied!" : "Copy Link"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void nativeShare(activeJourney.id, shareUrlsById[activeJourney.id]!)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800"
                  >
                    <Share2 className="h-3 w-3" aria-hidden="true" />
                    Share
                  </button>
                  <a
                    href={shareUrlsById[activeJourney.id]}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800"
                  >
                    Preview Share Page
                  </a>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-600">
                  For security, only the token hash is stored. Generate a fresh link if needed:
                </span>
                <button
                  type="button"
                  onClick={() => void handleRegenerateShare(activeJourney.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  New Link
                </button>
              </div>
            )}
          </div>

          {/* Opt-in Live Location Controls */}
          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">Opt-In Live Location Sharing</span>
              {liveSharingJourneyId === activeJourney.id ? (
                <button
                  type="button"
                  onClick={stopLiveLocation}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  <StopCircle className="h-3 w-3" aria-hidden="true" />
                  Stop Sharing GPS
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startLiveLocation(activeJourney.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-teal-600 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-700 hover:bg-teal-50"
                >
                  <LocateFixed className="h-3 w-3" aria-hidden="true" />
                  Enable Live GPS
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-600">
              {locationStatusMsg ||
                "Off by default. Captures coordinates only while open and enabled; stops when you end or revoke the journey."}
            </p>
          </div>

          {/* Primary Journey Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={activeJourney.status === "SOS"}
              onClick={() => void handleAction(activeJourney.id, "check-in")}
              className="rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              Check in OK
            </button>
            <button
              type="button"
              disabled={activeJourney.status === "SOS"}
              onClick={() =>
                void handleAction(activeJourney.id, "", { extendMinutes: 15 }, "PATCH")
              }
              className="rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              Extend +15 min
            </button>
            <button
              type="button"
              onClick={() => void handleAction(activeJourney.id, "end", { outcome: "safe" })}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Arrived Safely
            </button>
            <button
              type="button"
              onClick={() => void handleAction(activeJourney.id, "revoke-share")}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
              Revoke &amp; End
            </button>
          </div>

          {/* Two-step SOS */}
          <div className="border-t border-slate-200 pt-2">
            {activeJourney.status === "SOS" ? (
              <button
                type="button"
                onClick={() => void handleAction(activeJourney.id, "sos", { action: "cancel" })}
                className="w-full rounded-xl border border-rose-300 bg-white py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
              >
                Cancel Active SOS State
              </button>
            ) : sosConfirmJourneyId === activeJourney.id ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleAction(activeJourney.id, "sos", { action: "trigger" })}
                  className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-700"
                >
                  Confirm SOS Alert Now
                </button>
                <button
                  type="button"
                  onClick={() => setSosConfirmJourneyId(null)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSosConfirmJourneyId(activeJourney.id)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-700"
              >
                <AlertOctagon className="h-4 w-4" aria-hidden="true" />
                Trigger SOS Alert
              </button>
            )}
          </div>
        </div>
      )}

      {/* Past / Recent Journeys */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Recent Journeys
        </h3>
        {loading ? (
          <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
        ) : journeys.length === 0 ? (
          <p className="text-xs text-slate-500">No journeys recorded yet.</p>
        ) : (
          <ul className="space-y-2">
            {journeys.slice(0, 5).map((j) => (
              <li
                key={j.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-800">
                    {j.originLabel} → {j.destinationLabel}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {new Date(j.startedAt).toLocaleString()}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    STATUS_BADGE_MAP[j.status]
                  }`}
                >
                  {j.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
