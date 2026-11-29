"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  Eye,
  Flag,
  MapPin,
  Radio,
  Shield,
  Users,
} from "lucide-react";

interface PreviewCorridor {
  id: "safest" | "shortcut";
  badge: string;
  title: string;
  destination: string;
  durationMin: number;
  distanceKm: string;
  exposureIndex: number;
  coveragePercent: number;
  whySelected: string;
  factors: string[];
  streetNotes: string;
  points: Array<[number, number]>;
}

const PREVIEW_CORRIDORS: PreviewCorridor[] = [
  {
    id: "safest",
    badge: "Safest available",
    title: "Mapped Lit Promenade",
    destination: "Central Transit Plaza",
    durationMin: 18,
    distanceKm: "1.45",
    exposureIndex: 18,
    coveragePercent: 78,
    whySelected:
      "Lowest modeled exposure with mapped sidewalks, street lighting tags, and 0 nearby reports.",
    factors: [
      "Sidewalks & footways mapped (86%)",
      "OSM lit=yes along 72% of segments",
      "0 active community observations within 150m",
    ],
    streetNotes: "Promenade Way · Lit",
    points: [
      [18, 52],
      [34, 46],
      [54, 40],
      [72, 34],
      [84, 24],
    ],
  },
  {
    id: "shortcut",
    badge: "Shortest alternative",
    title: "Canal Back-Lane Shortcut",
    destination: "Central Transit Plaza",
    durationMin: 14,
    distanceKm: "1.12",
    exposureIndex: 54,
    coveragePercent: 42,
    whySelected:
      "Faster direct shortcut, but crosses unmapped alley segments and 2 unverified lighting reports.",
    factors: [
      "2 active unverified reports (poor lighting)",
      "Missing OSM sidewalk tags on 58% of length",
      "Incomplete lighting metadata (verify locally)",
    ],
    streetNotes: "Canal Lane · Unlit",
    points: [
      [18, 52],
      [36, 58],
      [58, 54],
      [74, 40],
      [84, 24],
    ],
  },
];

const HERO_PHRASES = ["to feel safer.", "clear street context.", "a calmer route."];

const MAP_LANDMARKS = [
  { name: "Old Town Walk", x: 54, y: 24 },
  { name: "Civic Promenade", x: 65, y: 56 },
  { name: "Transit Square", x: 86, y: 24 },
  { name: "Library Crossing", x: 48, y: 78 },
  { name: "Riverside Path", x: 88, y: 68 },
];

const STREET_LINES = Array.from({ length: 19 }, (_, idx) => idx - 9);

function ArchitecturalCityGrid({ variant }: { variant: "paper" | "lens" }) {
  const patternId = useId();
  const isLens = variant === "lens";
  const spacing = 46;

  return (
    <svg
      viewBox="0 0 1200 760"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
      className="size-full"
    >
      <defs>
        <pattern id={patternId} width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="0.9" fill="var(--sr-ink)" fillOpacity="0.14" />
        </pattern>
      </defs>

      {isLens && <rect width="1200" height="760" fill="var(--sr-map-block)" />}

      <g transform="translate(640 410) rotate(-12)">
        {!isLens &&
          STREET_LINES.slice(0, -1).map((i) =>
            STREET_LINES.slice(0, -1).map((j) => {
              const seed = Math.sin(i * 91.3 + j * 217.7) * 10000;
              const tone = seed - Math.floor(seed);
              if (tone < 0.34) return null;
              return (
                <rect
                  key={`blk-${i}-${j}`}
                  x={i * spacing + 4}
                  y={j * spacing + 4}
                  width={spacing - 8}
                  height={spacing - 8}
                  rx="2"
                  fill="var(--sr-paper-block)"
                  fillOpacity={0.38 + tone * 0.52}
                />
              );
            })
          )}

        {[
          { i: 2, j: -2 },
          { i: -3, j: 1 },
          { i: 4, j: 2 },
        ].map((p) => (
          <g key={`park-${p.i}-${p.j}`}>
            <rect
              x={p.i * spacing + 4}
              y={p.j * spacing + 4}
              width={spacing * 2 - 8}
              height={spacing - 8}
              rx="4"
              fill={isLens ? "var(--sr-map-park)" : "var(--sr-paper-park)"}
            />
            {!isLens && (
              <rect
                x={p.i * spacing + 4}
                y={p.j * spacing + 4}
                width={spacing * 2 - 8}
                height={spacing - 8}
                rx="4"
                fill={`url(#${patternId})`}
              />
            )}
          </g>
        ))}
      </g>

      <path
        d="M 420 790 C 580 560, 700 490, 880 370 S 1100 90, 1250 15"
        stroke={isLens ? "var(--sr-map-water)" : "var(--sr-paper-water)"}
        strokeWidth="36"
        strokeLinecap="round"
      />

      <g transform="translate(640 410) rotate(-12)">
        {STREET_LINES.map((k) => {
          const isAvenue = k % 4 === 0;
          return (
            <g key={`line-${k}`}>
              <line
                x1={k * spacing}
                x2={k * spacing}
                y1={-600}
                y2={600}
                stroke={isLens || isAvenue ? "var(--sr-map-road)" : "var(--sr-ink)"}
                strokeWidth={isLens ? (isAvenue ? 14 : 9) : isAvenue ? 9 : 1}
                strokeOpacity={isLens || isAvenue ? 1 : 0.08}
              />
              <line
                x1={-850}
                x2={850}
                y1={k * spacing}
                y2={k * spacing}
                stroke={isLens || isAvenue ? "var(--sr-map-road)" : "var(--sr-ink)"}
                strokeWidth={isLens ? (isAvenue ? 14 : 9) : isAvenue ? 9 : 1}
                strokeOpacity={isLens || isAvenue ? 1 : 0.08}
              />
            </g>
          );
        })}

        {!isLens && (
          <g fill="var(--sr-ink)" fillOpacity="0.28" fontSize="8" fontWeight="600" letterSpacing="1.6">
            <text x={0} y={-2.5 * spacing} textAnchor="middle">
              LIT PROMENADE
            </text>
            <text x={4 * spacing} y={1.5 * spacing} textAnchor="middle">
              CIVIC CROSSING
            </text>
            <text
              x={-4 * spacing}
              y={1.5 * spacing}
              transform={`rotate(-90 ${-4 * spacing} ${1.5 * spacing})`}
              textAnchor="middle"
            >
              PARK WALKWAY
            </text>
          </g>
        )}
      </g>
    </svg>
  );
}

export function HeroShowcase() {
  const [activeCorridorId, setActiveCorridorId] = useState<"safest" | "shortcut">("safest");
  const [phraseIdx, setPhraseIdx] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;
    const id = window.setInterval(() => {
      setPhraseIdx((prev) => (prev + 1) % HERO_PHRASES.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, []);

  const activeCorridor = useMemo(
    () => PREVIEW_CORRIDORS.find((c) => c.id === activeCorridorId) ?? PREVIEW_CORRIDORS[0]!,
    [activeCorridorId]
  );

  const polylineStr = activeCorridor.points.map(([x, y]) => `${x},${y}`).join(" ");
  const altCorridor = PREVIEW_CORRIDORS.find((c) => c.id !== activeCorridorId)!;
  const altPolylineStr = altCorridor.points.map(([x, y]) => `${x},${y}`).join(" ");

  return (
    <section
      aria-labelledby="hero-headline"
      className="relative isolate overflow-hidden rounded-b-[28px] bg-[var(--sr-panel)] pt-24 pb-12 sm:pt-28 sm:pb-16 lg:min-h-[680px] lg:rounded-b-[40px] lg:pt-32 lg:pb-20"
    >
      {/* Full-bleed paper street backdrop */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="size-full"
          style={{
            WebkitMaskImage:
              "linear-gradient(100deg, rgba(0,0,0,0.14) 16%, rgba(0,0,0,0.42) 38%, rgba(0,0,0,0.95) 60%)",
            maskImage:
              "linear-gradient(100deg, rgba(0,0,0,0.14) 16%, rgba(0,0,0,0.42) 38%, rgba(0,0,0,0.95) 60%)",
          }}
        >
          <ArchitecturalCityGrid variant="paper" />
        </div>

        {MAP_LANDMARKS.map((item) => (
          <span
            key={item.name}
            style={{ left: `${item.x}%`, top: `${item.y}%` }}
            className="font-sr-display hidden -translate-x-1/2 -translate-y-1/2 text-[22px] font-medium tracking-[-0.03em] text-[var(--sr-ink)]/[0.1] lg:absolute lg:block"
          >
            {item.name}
          </span>
        ))}
      </div>

      {/* Main content layout */}
      <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-8">
        {/* Left Hero Typography */}
        <div
          className="space-y-6 lg:col-span-7"
          style={{ textShadow: "0 0 18px var(--sr-panel)" }}
        >
          <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--sr-secondary)]">
            <span aria-hidden="true" className="size-2 rounded-full bg-[#F6B51E]" />
            <span>Women-focused pedestrian safety &amp; awareness platform</span>
          </div>

          <h1
            id="hero-headline"
            className="font-sr-display text-[clamp(2.15rem,4.9vw,4.35rem)] leading-[1.03] font-medium tracking-[-0.035em] text-[var(--sr-ink)]"
          >
            <span className="block">Every journey deserves</span>
            <span className="mt-1 inline-block text-[var(--sr-accent-ink)]">
              <span className="border-b-[4px] border-[#F6B51E] pb-0.5">
                {HERO_PHRASES[phraseIdx]}
              </span>
            </span>
          </h1>

          <p className="max-w-[35rem] text-[16px] leading-[1.6] text-[var(--sr-secondary)] sm:text-[17px]">
            Navigate your city with more awareness. SafeRoute helps pedestrians explore route
            alternatives using community observations, street infrastructure and available safety
            data — helping women and communities make more informed travel decisions.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/planner"
              className="sr-cta focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sr-ink)]/50"
            >
              <span aria-hidden="true" className="sr-cta-fill" />
              <span>Plan a Safe Route</span>
              <span aria-hidden="true" className="sr-cta-tile">
                <ArrowUpRight className="sr-cta-arrow" strokeWidth={2.2} />
              </span>
            </Link>

            <Link
              href="/planner?mode=demo"
              className="sr-ghost focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sr-ink)]/40"
            >
              <Compass
                className="size-[18px] text-[var(--sr-secondary)]"
                strokeWidth={1.6}
                aria-hidden="true"
              />
              <span>Explore the Map</span>
            </Link>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-[13px] text-[var(--sr-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2
                className="size-3.5 text-[var(--sr-safe)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Explainable exposure &amp; data coverage
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users
                className="size-3.5 text-[var(--sr-safe)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Community observations
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Radio
                className="size-3.5 text-[var(--sr-safe)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Trusted-contact sharing &amp; SOS
            </span>
          </div>

          <p className="max-w-xl text-[12.5px] leading-relaxed text-[var(--sr-muted)]">
            No route can be guaranteed safe. SafeRoute does not predict crime or dispatch
            emergency services; estimates reflect available OpenStreetMap attributes and unverified
            community observations.
          </p>
        </div>

        {/* Right Hero Phone Preview Window */}
        <div className="relative mx-auto w-full max-w-[310px] lg:col-span-5 lg:ml-auto lg:mr-0">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-10 inset-y-8 -z-10"
            style={{
              background:
                "radial-gradient(closest-side, rgba(246,181,30,0.22), transparent)",
            }}
          />

          <div className="sr-phone-frame">
            <div className="sr-phone-bezel">
              <div className="sr-phone-screen relative overflow-hidden">
                <div className="relative h-[248px] w-full overflow-hidden">
                  <div className="absolute inset-0 scale-125">
                    <ArchitecturalCityGrid variant="lens" />
                  </div>

                  <svg
                    viewBox="0 0 100 80"
                    className="absolute inset-0 size-full"
                    aria-hidden="true"
                  >
                    <polyline
                      points={altPolylineStr}
                      fill="none"
                      stroke="var(--sr-ink)"
                      strokeOpacity="0.4"
                      strokeWidth="2.4"
                      strokeDasharray="2 3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <polyline
                      points={polylineStr}
                      fill="none"
                      stroke={activeCorridorId === "safest" ? "var(--sr-safe)" : "#D97706"}
                      strokeWidth="3.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle
                      cx="18"
                      cy="52"
                      r="3.8"
                      fill="var(--sr-ink)"
                      stroke="var(--sr-card)"
                      strokeWidth="1.5"
                    />
                    <circle cx="84" cy="24" r="4.2" fill="#F6B51E" stroke="#14161B" strokeWidth="1.5" />
                  </svg>

                  <div
                    className="absolute inset-x-0 top-0 px-3.5 pt-3 pb-6"
                    style={{
                      background:
                        "linear-gradient(to bottom, color-mix(in srgb, var(--sr-card) 96%, transparent) 55%, transparent)",
                    }}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--sr-ink)]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="grid size-4 place-items-center rounded-[5px] bg-[#F6B51E]">
                          <Shield className="size-2.5 text-[#14161B]" strokeWidth={2.4} />
                        </span>
                        SafeRoute
                      </span>
                      <span className="rounded-md bg-[var(--sr-panel)] px-2 py-0.5 text-[10px] font-medium text-[var(--sr-muted)]">
                        Illustrative Preview
                      </span>
                    </div>

                    <div className="mt-2 rounded-xl border border-[var(--sr-line)] bg-[var(--sr-card)] px-2.5 py-2 shadow-[0_8px_18px_-14px_rgba(0,0,0,0.35)]">
                      <div className="flex items-center gap-2 text-[11px]">
                        <MapPin className="size-3 shrink-0 text-[var(--sr-safe)]" />
                        <span className="truncate font-medium text-[var(--sr-ink)]">
                          Library Square Walk
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 border-t border-[var(--sr-line)] pt-1 text-[11px]">
                        <Flag className="size-3 shrink-0 text-[var(--sr-accent-ink)]" />
                        <span className="truncate font-medium text-[var(--sr-ink)]">
                          {activeCorridor.destination}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom interactive sheet inside phone */}
                <div className="relative z-10 -mt-5 rounded-t-[20px] border-t border-[var(--sr-line)] bg-[var(--sr-card)] px-3.5 pt-2.5 pb-3.5 shadow-[0_-12px_24px_-18px_rgba(0,0,0,0.4)]">
                  <span className="mx-auto mb-2 block h-1 w-8 rounded-full bg-[var(--sr-ink)]/15" />

                  <div
                    role="tablist"
                    aria-label="Illustrative route comparison preview"
                    className="grid grid-cols-2 gap-1.5"
                  >
                    {PREVIEW_CORRIDORS.map((item) => {
                      const active = item.id === activeCorridorId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActiveCorridorId(item.id)}
                          className={`rounded-xl border p-2 text-left transition-colors ${
                            active
                              ? "border-[var(--sr-ink)] bg-[var(--sr-panel)]"
                              : "border-[var(--sr-line)] bg-[var(--sr-card)] hover:border-[var(--sr-ink)]/35"
                          }`}
                        >
                          <span
                            className={`block text-[10px] font-semibold ${
                              item.id === "safest"
                                ? "text-[var(--sr-safe)]"
                                : "text-[var(--sr-accent-ink)]"
                            }`}
                          >
                            {item.id === "safest" ? "Safest" : "Shortest"}
                          </span>
                          <span className="mt-0.5 block font-mono text-[12px] font-semibold tabular-nums text-[var(--sr-ink)]">
                            {item.durationMin}m · {item.distanceKm} km
                          </span>
                          <span className="block whitespace-nowrap text-[10px] tabular-nums text-[var(--sr-muted)]">
                            Exp {item.exposureIndex} · {item.coveragePercent}% cov
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-2.5 rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] p-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-semibold text-[var(--sr-ink)]">
                        {activeCorridor.badge}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--sr-secondary)] tabular-nums">
                        {activeCorridor.streetNotes}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[var(--sr-secondary)]">
                      {activeCorridor.whySelected}
                    </p>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[var(--sr-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <Eye className="size-3" />
                      {activeCorridor.factors[0]}
                    </span>
                  </div>

                  <Link
                    href="/planner"
                    className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#14161B] px-3 text-[12.5px] font-medium text-white transition hover:bg-[#242730] dark:bg-[#F6B51E] dark:text-[#14161B] dark:hover:bg-[#f8c13d]"
                  >
                    <span>Compare real routes</span>
                    <ArrowRight className="size-3.5 text-[#F6B51E] dark:text-[#14161B]" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
