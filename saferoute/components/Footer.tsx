import Link from "next/link";
import { BrandLogo } from "./BrandLogo";

export function Footer() {
  return (
    <footer className="border-t border-[var(--sr-line)] bg-[var(--sr-panel)] text-[var(--sr-secondary)]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-start">
          <div className="max-w-md space-y-2.5">
            <BrandLogo />
            <p className="text-xs leading-relaxed text-[var(--sr-secondary)]">
              SafeRoute — Safer Journeys. Stronger Communities. Problem Statement PS 01 by{" "}
              <strong className="font-semibold text-[var(--sr-ink)]">Team Derek.exe</strong> (Bishal
              Saha).
            </p>
            <p className="text-xs leading-relaxed text-[var(--sr-muted)]">
              Safety estimates are relative heuristic insights from available OpenStreetMap data
              and unverified community observations. No route can be guaranteed safe, and SafeRoute
              does not dispatch emergency services.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-6 text-xs sm:grid-cols-3">
            <div className="space-y-2">
              <h2 className="font-semibold text-[var(--sr-ink)]">Navigation</h2>
              <ul className="space-y-1.5">
                <li>
                  <Link href="/planner" className="hover:text-[var(--sr-ink)] hover:underline">
                    Journey Planner
                  </Link>
                </li>
                <li>
                  <Link
                    href="/planner?mode=demo"
                    className="hover:text-[var(--sr-ink)] hover:underline"
                  >
                    Demonstration Mode
                  </Link>
                </li>
                <li>
                  <Link href="/auth" className="hover:text-[var(--sr-ink)] hover:underline">
                    Sign In / Account
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <h2 className="font-semibold text-[var(--sr-ink)]">Transparency</h2>
              <ul className="space-y-1.5">
                <li>
                  <Link href="/methodology" className="hover:text-[var(--sr-ink)] hover:underline">
                    Scoring Methodology
                  </Link>
                </li>
                <li>
                  <Link href="/sources" className="hover:text-[var(--sr-ink)] hover:underline">
                    Data Sources &amp; Limits
                  </Link>
                </li>
                <li>
                  <Link href="/privacy" className="hover:text-[var(--sr-ink)] hover:underline">
                    Privacy &amp; Disclaimers
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <h2 className="font-semibold text-[var(--sr-ink)]">Map Attribution</h2>
              <ul className="space-y-1.5">
                <li>
                  <a
                    href="https://www.openstreetmap.org/copyright"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[var(--sr-ink)] hover:underline"
                  >
                    © OpenStreetMap contributors
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.openstreetmap.org/fixthemap"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[var(--sr-ink)] hover:underline"
                  >
                    Fix map data on OSM
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
