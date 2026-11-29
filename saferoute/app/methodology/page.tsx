import { AlertTriangle, CheckCircle2, Info, Layers } from "lucide-react";
import {
  DEFAULT_SAFETY_MODEL_CONFIG,
  REPORT_CATEGORY_LABELS,
} from "@/lib/safety/weights";

export default function MethodologyPage() {
  const cfg = DEFAULT_SAFETY_MODEL_CONFIG;

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
      <header className="space-y-3 border-b border-[var(--sr-line)] pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sr-safe)]">
          Transparent Heuristic Model
        </p>
        <h1 className="font-sr-display text-3xl font-semibold tracking-tight text-[var(--sr-ink)]">
          Explainable Route Safety &amp; Coverage Methodology
        </h1>
        <p className="text-sm leading-relaxed text-[var(--sr-secondary)] sm:text-base">
          SafeRoute calculates deterministic, inspectable route exposure estimates. It is a
          decision-support heuristic—not a crime prediction model, probability score, or safety
          guarantee.
        </p>
      </header>

      <div
        role="note"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/45 dark:text-amber-100"
      >
        <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          Prominent Limitation Statement
        </div>
        <p className="mt-1.5 leading-relaxed">
          No route estimate can guarantee personal safety. Absence of community reports does NOT
          imply safe conditions, and single unverified reports are never treated as confirmed facts.
          Always apply your own judgment and local awareness.
        </p>
      </div>

      <section className="space-y-3 rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--sr-ink)]">
          <Layers className="h-5 w-5 text-[var(--sr-safe)]" aria-hidden="true" />
          1. Inputs &amp; Separation of Exposure vs. Coverage
        </h2>
        <p className="text-sm leading-relaxed text-[var(--sr-secondary)]">
          Each candidate pedestrian polyline is split deterministically into segments of up to{" "}
          <strong>80 meters</strong>. For each segment, the engine evaluates two independent
          dimensions:
        </p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--sr-secondary)]">
          <li>
            <strong className="text-[var(--sr-ink)]">Modeled Exposure Index (0–100, lower is better):</strong> Combines mapped
            pedestrian infrastructure, lighting tags (when available), departure context (daytime vs
            nighttime), and active unverified community reports within{" "}
            <strong className="text-[var(--sr-ink)]">{cfg.reportInfluenceRadiusMeters}m</strong>.
          </li>
          <li>
            <strong className="text-[var(--sr-ink)]">Data Coverage (0–100%):</strong> Measures how much of the route&apos;s length
            actually has retrieved OpenStreetMap infrastructure attributes (65% weight) and street
            lighting tags (35% weight). Missing tags lower coverage rather than inflating safety.
          </li>
          <li>
            <strong className="text-[var(--sr-ink)]">Limited Information Gate:</strong> When coverage is below{" "}
            <strong className="text-[var(--sr-ink)]">{cfg.minCoverageThresholdPercent}%</strong> and no active nearby reports exist,
            SafeRoute displays <em>&ldquo;Limited information&rdquo;</em> rather than pretending to
            know conditions.
          </li>
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6">
        <h2 className="text-lg font-bold text-[var(--sr-ink)]">2. Deterministic Pseudocode</h2>
        <pre className="overflow-x-auto rounded-xl border border-[var(--sr-line)] bg-[#14161B] p-4 font-mono text-xs leading-relaxed text-slate-100">
{`for each segment (<= 80m) along route:
  base = hasOsmEdgeData ? ${cfg.baselineKnownSegmentExposure} : ${cfg.unknownDataSegmentExposure}
  adjust base for footway/sidewalk (-4 to -7) or arterial without sidewalk (+9 day / +14 night)
  if lighting == "yes": base -= (night ? 4 : 1)
  else if lighting == "no": base += (night ? 18 : 4)
  else if night: base += 7  // explicit unknown nighttime lighting penalty

  rawPenalty = 0
  for each report where status == UNVERIFIED and not expired and dist <= ${cfg.reportInfluenceRadiusMeters}m:
    freshness = 0.5 ^ (ageHours / halfLifeHours[category])
    distFactor = 1 - (dist / ${cfg.reportInfluenceRadiusMeters}) * 0.7
    confBoost = 1 + min(confirmations, ${cfg.maxConfirmationCount}) * ${cfg.confirmationStepBoost}
    rawPenalty += 18 * freshness * distFactor * (severity / 3) * catWeight * nightMult * confBoost

  segmentExposure = clamp(0, 100, base + 58 * (1 - exp(-rawPenalty / 32)))

routeExposure = sum(segmentExposure * segmentLength) / totalRouteLength
coveragePct = 0.65 * infraKnownPct + 0.35 * lightingKnownPct`}
        </pre>
      </section>

      <section className="space-y-4 rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6">
        <h2 className="text-lg font-bold text-[var(--sr-ink)]">
          3. Category Weights &amp; Freshness Half-Lives
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--sr-line)] text-xs uppercase text-[var(--sr-muted)]">
                <th className="py-2 pr-4">Category</th>
                <th className="py-2 pr-4">Base Weight</th>
                <th className="py-2 pr-4">Night Multiplier</th>
                <th className="py-2">Half-Life (hours)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sr-line)] text-[var(--sr-secondary)]">
              {(Object.keys(REPORT_CATEGORY_LABELS) as Array<keyof typeof REPORT_CATEGORY_LABELS>).map(
                (key) => (
                  <tr key={key}>
                    <td className="py-2.5 pr-4 font-medium text-[var(--sr-ink)]">
                      {REPORT_CATEGORY_LABELS[key]}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs">{cfg.categoryWeight[key]}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs">
                      {cfg.nightMultiplierByCategory[key]}×
                    </td>
                    <td className="py-2.5 font-mono text-xs">
                      {cfg.categoryHalfLifeHours[key]}h
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-[var(--sr-muted)]">
          Reports marked <strong>RESOLVED</strong>, <strong>HIDDEN</strong>, or{" "}
          <strong>REJECTED</strong>, expired temporary reports, and reports older than{" "}
          {cfg.maxReportAgeHours / 24} days are excluded from active route calculations.
        </p>
      </section>

      <section className="space-y-3 rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--sr-ink)]">
          <Info className="h-5 w-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          4. Synthetic Worked Example
        </h2>
        <p className="text-sm text-[var(--sr-secondary)]">
          Using explicitly synthetic values for a 200m nighttime street segment:
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] p-4 text-xs leading-relaxed">
            <p className="font-semibold text-[var(--sr-ink)]">
              Synthetic Case A (Mapped sidewalk, no nearby reports, unknown lighting)
            </p>
            <p className="mt-1 text-[var(--sr-secondary)]">
              Base (14) - sidewalk (-3) + unknown night lighting (+7) ={" "}
              <strong className="text-[var(--sr-ink)]">Exposure 18 (Lower modeled exposure)</strong>. Infrastructure coverage = 100%,
              Lighting coverage = 0% → <strong className="text-[var(--sr-ink)]">Combined Coverage = 65%</strong>.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--sr-line)] bg-[var(--sr-panel)] p-4 text-xs leading-relaxed">
            <p className="font-semibold text-[var(--sr-ink)]">
              Synthetic Case B (Unlit alley + 1 fresh severity-4 Poor Lighting report at 30m)
            </p>
            <p className="mt-1 text-[var(--sr-secondary)]">
              Base (14) + alley (+12) + unlit night (+18) + report penalty (~32) ={" "}
              <strong className="text-[var(--sr-ink)]">Exposure ~76 (Elevated modeled exposure)</strong>.
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-2 rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--sr-ink)]">
          <CheckCircle2 className="h-5 w-5 text-[var(--sr-safe)]" aria-hidden="true" />
          5. Known Blind Spots
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--sr-secondary)]">
          <li>Sparse or outdated OpenStreetMap `lit` and `sidewalk` tags in many neighborhoods.</li>
          <li>Low community participation in low-density areas creates reporting blind spots.</li>
          <li>
            No real-time official crime, police dispatch, weather, or active foot-traffic density
            feeds are integrated.
          </li>
        </ul>
      </section>
    </div>
  );
}
