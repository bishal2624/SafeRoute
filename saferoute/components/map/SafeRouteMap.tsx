"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type {
  LatLng,
  PlannedRouteCandidate,
  SafetyReportItem,
} from "@/components/planner/types";

export type MapPickTarget = "none" | "origin" | "destination" | "report";

interface SafeRouteMapProps {
  center: LatLng;
  origin: LatLng | null;
  destination: LatLng | null;
  reportPin: LatLng | null;
  liveLocation?: LatLng | null;
  routes: PlannedRouteCandidate[];
  selectedRouteId: string | null;
  reports: SafetyReportItem[];
  pickTarget: MapPickTarget;
  onMapClick: (coords: LatLng) => void;
  onSelectRoute?: (routeId: string) => void;
  onConfirmReport?: (reportId: string) => void;
  onResolveReport?: (reportId: string) => void;
  fitVersion?: number;
}

const REPORT_CATEGORY_NAMES: Record<SafetyReportItem["category"], string> = {
  POOR_LIGHTING: "Poor or broken lighting",
  UNSAFE_CROSSING: "Unsafe crossing",
  ROAD_HAZARD: "Road or sidewalk hazard",
  HARASSMENT: "Harassment or threatening behavior",
  SUSPICIOUS_ACTIVITY: "Suspicious activity",
  OBSTRUCTION: "Obstruction or inaccessible path",
  OTHER: "Other safety concern",
};

function makeCirclePinIcon(label: string, bg: string, border: string, textColor = "#ffffff") {
  return L.divIcon({
    className: "saferoute-pin-icon",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};border:2.5px solid ${border};color:${textColor};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;box-shadow:0 2px 8px rgba(15,23,42,0.45);">${label}</div>`,
  });
}

function makeReportIcon(report: SafetyReportItem) {
  const isResolved = report.status === "RESOLVED";
  const bg = isResolved
    ? "#64748b"
    : report.severity >= 4
      ? "#dc2626"
      : report.severity >= 3
        ? "#d97706"
        : "#0284c7";
  const border = report.isDemo ? "#fde047" : "#ffffff";
  const symbol = isResolved ? "✓" : "!";
  return L.divIcon({
    className: "saferoute-pin-icon",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div style="width:24px;height:24px;border-radius:8px;background:${bg};border:2px solid ${border};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;box-shadow:0 2px 6px rgba(15,23,42,0.35);">${symbol}</div>`,
  });
}

function segmentColor(exposureIndex: number, hasInfra: boolean): string {
  if (!hasInfra) return "#6366f1";
  if (exposureIndex <= 28) return "#0d9488";
  if (exposureIndex <= 52) return "#d97706";
  return "#dc2626";
}

function buildReportPopupDom(
  report: SafetyReportItem,
  onConfirmReport?: (reportId: string) => void,
  onResolveReport?: (reportId: string) => void
): HTMLElement {
  const root = document.createElement("div");
  root.className = "max-w-xs space-y-1.5 text-xs";

  const badges = document.createElement("div");
  badges.className = "flex flex-wrap items-center gap-1";

  const sourceBadge = document.createElement("span");
  sourceBadge.className =
    "rounded bg-[var(--sr-ink)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--sr-page)]";
  sourceBadge.textContent = report.isDemo ? "SYNTHETIC DEMO" : "Community-reported";
  badges.appendChild(sourceBadge);

  const statusBadge = document.createElement("span");
  statusBadge.className =
    "rounded bg-[var(--sr-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--sr-accent-ink)]";
  statusBadge.textContent = report.status === "UNVERIFIED" ? "Unverified" : report.status;
  badges.appendChild(statusBadge);
  root.appendChild(badges);

  const title = document.createElement("p");
  title.className = "font-semibold text-[var(--sr-ink)]";
  title.textContent = `${REPORT_CATEGORY_NAMES[report.category]} (Severity ${report.severity}/5)`;
  root.appendChild(title);

  const desc = document.createElement("p");
  desc.className = "text-[var(--sr-secondary)]";
  desc.textContent = report.description;
  root.appendChild(desc);

  const conf = document.createElement("p");
  conf.className = "text-[11px] text-[var(--sr-muted)]";
  conf.textContent = `Peer confirmations: ${report.confirmationsCount}`;
  root.appendChild(conf);

  const actions = document.createElement("div");
  actions.className = "flex flex-wrap gap-1.5 pt-1";

  if (report.status === "UNVERIFIED" && onConfirmReport) {
    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.disabled = report.viewerHasConfirmed;
    confirmBtn.className =
      "rounded bg-teal-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50";
    confirmBtn.textContent = report.viewerHasConfirmed ? "Confirmed" : "Still present";
    confirmBtn.addEventListener("click", () => onConfirmReport(report.id));
    actions.appendChild(confirmBtn);
  }

  if (report.isMine && report.status === "UNVERIFIED" && onResolveReport) {
    const resolveBtn = document.createElement("button");
    resolveBtn.type = "button";
    resolveBtn.className =
      "rounded border border-[var(--sr-line)] bg-[var(--sr-panel)] px-2 py-1 text-[11px] font-semibold text-[var(--sr-ink)]";
    resolveBtn.textContent = "Mark resolved";
    resolveBtn.addEventListener("click", () => onResolveReport(report.id));
    actions.appendChild(resolveBtn);
  }

  if (actions.childNodes.length > 0) {
    root.appendChild(actions);
  }

  return root;
}

export default function SafeRouteMap({
  center,
  origin,
  destination,
  reportPin,
  liveLocation,
  routes,
  selectedRouteId,
  reports,
  pickTarget,
  onMapClick,
  onSelectRoute,
  onConfirmReport,
  onResolveReport,
  fitVersion = 0,
}: SafeRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const pinsLayerRef = useRef<L.LayerGroup | null>(null);
  const reportsLayerRef = useRef<L.LayerGroup | null>(null);

  const pickTargetRef = useRef<MapPickTarget>(pickTarget);
  const onMapClickRef = useRef(onMapClick);

  useEffect(() => {
    pickTargetRef.current = pickTarget;
    onMapClickRef.current = onMapClick;
  }, [pickTarget, onMapClick]);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const tileUrl =
      process.env.NEXT_PUBLIC_TILE_URL_TEMPLATE ||
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    const tileAttr =
      process.env.NEXT_PUBLIC_TILE_ATTRIBUTION || "© OpenStreetMap contributors";
    const attributionHtml = `${tileAttr} | <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Fix the map</a>`;

    const map = L.map(el, {
      center: [center.lat, center.lng],
      zoom: 14,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    });

    L.tileLayer(tileUrl, {
      attribution: attributionHtml,
      maxZoom: 19,
    }).addTo(map);

    routesLayerRef.current = L.layerGroup().addTo(map);
    reportsLayerRef.current = L.layerGroup().addTo(map);
    pinsLayerRef.current = L.layerGroup().addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (pickTargetRef.current !== "none") {
        onMapClickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    });

    mapRef.current = map;

    return () => {
      map.off();
      map.remove();
      mapRef.current = null;
      routesLayerRef.current = null;
      reportsLayerRef.current = null;
      pinsLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update cursor when pickTarget changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getContainer().style.cursor = pickTarget !== "none" ? "crosshair" : "";
  }, [pickTarget]);

  // Fit bounds when routes or fitVersion change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const points: [number, number][] = [];
    if (origin) points.push([origin.lat, origin.lng]);
    if (destination) points.push([destination.lat, destination.lng]);
    for (const r of routes) {
      for (const c of r.coordinates) {
        points.push([c.lat, c.lng]);
      }
    }
    if (points.length >= 2) {
      map.fitBounds(L.latLngBounds(points), {
        padding: [36, 36],
        maxZoom: 16,
        animate: false,
      });
    } else if (points.length === 1) {
      map.setView(points[0]!, 15, { animate: false });
    } else {
      map.setView([center.lat, center.lng], 14, { animate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitVersion, routes.length]);

  // Render candidate route polylines & segment overlays
  useEffect(() => {
    const layer = routesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const selectedRoute =
      routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null;

    for (const route of routes) {
      if (selectedRoute && route.id === selectedRoute.id) continue;
      const line = L.polyline(
        route.coordinates.map((c) => [c.lat, c.lng] as [number, number]),
        {
          color: "#4B4F58",
          weight: 5,
          opacity: 0.55,
          dashArray: "8 8",
        }
      );
      line.on("click", () => onSelectRoute?.(route.id));
      const pop = document.createElement("div");
      pop.className = "text-xs";
      pop.textContent = `Alternative: ${route.evaluation.exposureLabel} · ${(
        route.distanceMeters / 1000
      ).toFixed(2)} km · ${Math.round(route.durationSeconds / 60)} min`;
      line.bindPopup(pop);
      line.addTo(layer);
    }

    if (selectedRoute) {
      if (selectedRoute.evaluation.segments.length > 0) {
        for (const seg of selectedRoute.evaluation.segments) {
          const segLine = L.polyline(
            [
              [seg.start.lat, seg.start.lng],
              [seg.end.lat, seg.end.lng],
            ],
            {
              color: segmentColor(seg.exposureIndex, seg.hasInfrastructureData),
              weight: 7,
              opacity: 0.92,
              dashArray: seg.hasInfrastructureData ? undefined : "6 6",
            }
          );
          const pop = document.createElement("div");
          pop.className = "max-w-xs space-y-1 text-xs";
          const h = document.createElement("p");
          h.className = "font-semibold text-[var(--sr-ink)]";
          h.textContent = `Segment #${seg.index + 1} (${Math.round(seg.lengthMeters)}m)`;
          pop.appendChild(h);
          const meta = document.createElement("p");
          meta.className = "text-[var(--sr-secondary)]";
          meta.textContent = `Exposure: ${Math.round(
            seg.exposureIndex
          )} · Lighting: ${seg.lightingStatus} · Sidewalk: ${seg.sidewalkStatus}`;
          pop.appendChild(meta);
          if (seg.factorNotes.length > 0) {
            const note = document.createElement("p");
            note.className = "text-[var(--sr-muted)]";
            note.textContent = seg.factorNotes.slice(0, 2).join(" • ");
            pop.appendChild(note);
          }
          segLine.bindPopup(pop);
          segLine.addTo(layer);
        }
      } else {
        L.polyline(
          selectedRoute.coordinates.map((c) => [c.lat, c.lng] as [number, number]),
          { color: "#0d9488", weight: 6, opacity: 0.9 }
        ).addTo(layer);
      }
    }
  }, [routes, selectedRouteId, onSelectRoute]);

  // Render origin, destination, report pin & live location markers
  useEffect(() => {
    const layer = pinsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (origin) {
      L.marker([origin.lat, origin.lng], {
        icon: makeCirclePinIcon("A", "#0F766E", "#FFFFFF"),
      })
        .bindPopup("Origin (A)")
        .addTo(layer);
    }
    if (destination) {
      L.marker([destination.lat, destination.lng], {
        icon: makeCirclePinIcon("B", "#14161B", "#F6B51E"),
      })
        .bindPopup("Destination (B)")
        .addTo(layer);
    }
    if (reportPin) {
      L.marker([reportPin.lat, reportPin.lng], {
        icon: makeCirclePinIcon("P", "#d97706", "#ffffff"),
      })
        .bindPopup("New Report Pin")
        .addTo(layer);
    }
    if (liveLocation) {
      L.marker([liveLocation.lat, liveLocation.lng], {
        icon: makeCirclePinIcon("●", "#2563eb", "#bfdbfe"),
      })
        .bindPopup("Latest Shared Location")
        .addTo(layer);
    }
  }, [origin, destination, reportPin, liveLocation]);

  // Render community/demo safety report markers
  useEffect(() => {
    const layer = reportsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const report of reports) {
      const marker = L.marker([report.lat, report.lng], {
        icon: makeReportIcon(report),
      });
      marker.bindPopup(() =>
        buildReportPopupDom(report, onConfirmReport, onResolveReport)
      );
      marker.addTo(layer);
    }
  }, [reports, onConfirmReport, onResolveReport]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={containerRef} className="h-full w-full" />

      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] hidden max-w-xs rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-panel)]/94 p-3 text-[11px] text-[var(--sr-secondary)] shadow-[0_12px_28px_-16px_rgba(20,22,27,0.32)] backdrop-blur-md sm:block">
        <p className="mb-1.5 font-semibold text-[var(--sr-ink)]">Segment Estimate Legend</p>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-full bg-teal-600" /> Lower exposure
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-full bg-amber-600" /> Moderate
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-full bg-rose-600" /> Elevated
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-full bg-indigo-500" /> Missing OSM infra
          </span>
        </div>
      </div>
    </div>
  );
}
