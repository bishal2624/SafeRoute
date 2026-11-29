import Link from "next/link";
import {
  ArrowRight,
  Compass,
  Eye,
  FileText,
  Radio,
  Shield,
  Users,
} from "lucide-react";
import { HeroShowcase } from "@/components/home/HeroShowcase";

export default function HomePage() {
  const demoEnabled = process.env.NEXT_PUBLIC_ENABLE_DEMO_MODE !== "false";

  return (
    <div className="flex flex-col bg-[var(--sr-page)] text-[var(--sr-ink)]">
      {/* Architectural Street-Atlas Hero */}
      <HeroShowcase />

      {/* How SafeRoute Works — Women-Focused Pedestrian Awareness */}
      <section
        id="how-it-works"
        className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:py-20"
      >
        <div className="flex flex-col justify-between gap-4 border-b border-[var(--sr-line)] pb-8 md:flex-row md:items-end">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-sr-display text-[28px] leading-[1.12] font-medium tracking-[-0.025em] text-[var(--sr-ink)] sm:text-[36px]">
              Safer Journeys. Stronger Communities.
            </h2>
            <p className="text-[15px] leading-relaxed text-[var(--sr-secondary)] sm:text-[16px]">
              Built for women and everyday pedestrians who want transparent street context before
              and during a walk — without exaggerated safety promises or black-box predictions.
            </p>
          </div>
          {demoEnabled && (
            <Link
              href="/planner?mode=demo"
              className="inline-flex items-center gap-2 self-start rounded-xl border border-[var(--sr-line)] bg-[var(--sr-card)] px-4 py-2.5 text-sm font-medium text-[var(--sr-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition hover:border-[var(--sr-ink)]/30 md:self-auto"
            >
              <Compass
                className="size-4 text-[var(--sr-safe)]"
                strokeWidth={1.6}
                aria-hidden="true"
              />
              <span>Explore demonstration</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        {/* Asymmetric editorial grid (2+1 rhythm) */}
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Primary Focus Block: Explainable Priority Selection */}
          <article className="flex flex-col justify-between rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6 shadow-[0_8px_24px_-18px_rgba(0,0,0,0.25)] lg:col-span-5">
            <div className="space-y-4">
              <div className="inline-flex size-10 items-center justify-center rounded-xl bg-[var(--sr-panel)] text-[var(--sr-ink)]">
                <Shield
                  className="size-5 text-[var(--sr-safe)]"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </div>

              <div className="space-y-2">
                <h3 className="font-sr-display text-[22px] font-medium tracking-[-0.02em] text-[var(--sr-ink)]">
                  Choose your route priority transparently
                </h3>
                <p className="text-sm leading-relaxed text-[var(--sr-secondary)]">
                  Switch cleanly between <strong>Safest</strong>, <strong>Balanced</strong>,{" "}
                  <strong>Lower modeled exposure</strong>, and <strong>Fastest</strong> routes. Each
                  corridor is scored along 80m segments using real OpenStreetMap sidewalks,
                  crossings, mapped lighting, and active nearby reports.
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-3 border-t border-[var(--sr-line)] pt-4 text-xs">
                <div className="rounded-xl bg-[var(--sr-panel)] p-3">
                  <dt className="text-[var(--sr-muted)]">Modeled Exposure</dt>
                  <dd className="mt-1 font-mono text-base font-medium tabular-nums text-[var(--sr-ink)]">
                    0–100 index
                  </dd>
                </div>
                <div className="rounded-xl bg-[var(--sr-panel)] p-3">
                  <dt className="text-[var(--sr-muted)]">Data Coverage</dt>
                  <dd className="mt-1 font-mono text-base font-medium tabular-nums text-[var(--sr-ink)]">
                    Separate gate
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-[var(--sr-line)] pt-4 text-sm">
              <span className="text-xs text-[var(--sr-muted)]">
                Missing data discloses Limited information
              </span>
              <Link
                href="/planner"
                className="inline-flex items-center gap-1 font-medium text-[var(--sr-ink)] hover:underline"
              >
                Open Planner <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </article>

          {/* Right Stacked List of Core Capabilities */}
          <div className="divide-y divide-[var(--sr-line)] rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-panel)] px-6 lg:col-span-7">
            <div className="flex gap-4 py-6">
              <div className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border border-[var(--sr-line)] bg-[var(--sr-card)] text-[var(--sr-secondary)]">
                <Eye className="size-4" strokeWidth={1.6} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[16px] font-medium text-[var(--sr-ink)]">
                  Pedestrian infrastructure &amp; explainable factors
                </h3>
                <p className="text-sm leading-relaxed text-[var(--sr-secondary)]">
                  Inspect exact contributing reasons on every route candidate: dedicated footways,
                  arterials missing sidewalks, nighttime unknown-lighting penalties, and active
                  observations within 150m.
                </p>
              </div>
            </div>

            <div className="flex gap-4 py-6">
              <div className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border border-[var(--sr-line)] bg-[var(--sr-card)] text-[var(--sr-secondary)]">
                <Users className="size-4" strokeWidth={1.6} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[16px] font-medium text-[var(--sr-ink)]">
                  Community-powered safety observations
                </h3>
                <p className="text-sm leading-relaxed text-[var(--sr-secondary)]">
                  Signed-in contributors flag broken streetlighting, unsafe crossings, or local
                  hazards. Observations stay clearly labeled as unverified, age via category
                  half-lives, and pass through moderation queues with audit history.
                </p>
              </div>
            </div>

            <div className="flex gap-4 py-6">
              <div className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border border-[var(--sr-line)] bg-[var(--sr-card)] text-[var(--sr-secondary)]">
                <Radio className="size-4" strokeWidth={1.6} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[16px] font-medium text-[var(--sr-ink)]">
                  Trusted-contact journey sharing &amp; SOS state
                </h3>
                <p className="text-sm leading-relaxed text-[var(--sr-secondary)]">
                  Start an active walk with a revocable 256-bit read-only link, periodic safety
                  check-ins, opt-in browser location updates with freshness checks, and instant SOS
                  status visibility for contacts you choose.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Transparency Footer Links */}
        <div className="mt-8 grid gap-4 rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6 sm:grid-cols-3">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--sr-ink)]">
              <FileText
                className="size-4 text-[var(--sr-muted)]"
                strokeWidth={1.6}
                aria-hidden="true"
              />
              Scoring Methodology
            </div>
            <p className="text-xs leading-relaxed text-[var(--sr-muted)]">
              Deterministic distance-weighted segment formula, decay rules, and modeled limits.
            </p>
            <Link
              href="/methodology"
              className="inline-block pt-1 text-xs font-medium text-[var(--sr-safe)] hover:underline"
            >
              View methodology →
            </Link>
          </div>

          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--sr-ink)]">
              <Compass
                className="size-4 text-[var(--sr-muted)]"
                strokeWidth={1.6}
                aria-hidden="true"
              />
              Verified Data Sources
            </div>
            <p className="text-xs leading-relaxed text-[var(--sr-muted)]">
              OpenStreetMap, Nominatim, FOSSGIS Valhalla, OSRM Foot, Overpass, and Google Routes.
            </p>
            <Link
              href="/sources"
              className="inline-block pt-1 text-xs font-medium text-[var(--sr-safe)] hover:underline"
            >
              Inspect data sources →
            </Link>
          </div>

          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--sr-ink)]">
              <Shield
                className="size-4 text-[var(--sr-muted)]"
                strokeWidth={1.6}
                aria-hidden="true"
              />
              Privacy &amp; Limitations
            </div>
            <p className="text-xs leading-relaxed text-[var(--sr-muted)]">
              Retention windows, SHA-256 token hashing, non-guarantee policy, and SOS boundaries.
            </p>
            <Link
              href="/privacy"
              className="inline-block pt-1 text-xs font-medium text-[var(--sr-safe)] hover:underline"
            >
              Read privacy &amp; limits →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
