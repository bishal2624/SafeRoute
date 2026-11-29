import { ExternalLink, Globe, Server } from "lucide-react";

const SOURCES = [
  {
    name: "OpenStreetMap Map Data & Standard Tile Server",
    org: "OpenStreetMap Foundation",
    url: "https://www.openstreetmap.org/copyright",
    policyUrl: "https://operations.osmfoundation.org/policies/tiles/",
    purpose: "Base map raster tiles and underlying crowd-mapped street geometry.",
    requirements:
      "Mandatory visible attribution (© OpenStreetMap contributors), valid HTTP Referer/User-Agent, no bulk tile scraping or aggressive prefetching.",
    limitations:
      "Best-effort donation-funded tile server with no SLA; production deployments should configure a dedicated tile CDN via NEXT_PUBLIC_TILE_URL_TEMPLATE.",
  },
  {
    name: "Nominatim Geocoding API",
    org: "OpenStreetMap Foundation",
    url: "https://nominatim.org/",
    policyUrl: "https://operations.osmfoundation.org/policies/nominatim/",
    purpose: "Debounced autocomplete and search address/landmark lookup (origin & destination).",
    requirements:
      "Minimum 3 characters for auto-lookup, 450ms client debounce with in-flight request cancellation, serialized <= 1 req/second upstream queue, valid SafeRoute User-Agent, plus client and PostgreSQL response caching.",
    limitations:
      "Fair-use public service best suited for normal user search; SafeRoute enforces debounce, caching, and serialized upstream throttling to respect Nominatim policy.",
  },
  {
    name: "FOSSGIS OSRM routed-foot Pedestrian Routing",
    org: "FOSSGIS e.V. / Project OSRM",
    url: "https://routing.openstreetmap.de/about.html",
    policyUrl: "https://project-osrm.org/docs/v5.24.0/api/",
    purpose: "Primary worldwide pedestrian (foot) route geometry, distances, durations, and turn-by-turn steps.",
    requirements:
      "Max 1 request/second, valid User-Agent, visible OSM attribution and 'Fix the map' link. (Note: router.project-osrm.org is car-only and deliberately avoided.)",
    limitations:
      "Data updated roughly every two days; shared community hardware without uptime SLA. Route queries are logged on FOSSGIS servers per their privacy notice.",
  },
  {
    name: "FOSSGIS Valhalla Routing & Trace Attributes",
    org: "FOSSGIS e.V. / Valhalla",
    url: "https://valhalla.github.io/valhalla/api/turn-by-turn/api-reference/",
    policyUrl: "https://valhalla.openstreetmap.de/",
    purpose:
      "Primary open-source multi-mode routing (pedestrian ~5.1 km/h, motorcycle/two-wheeler, auto) and /trace_attributes extraction of OSM road_class, use, and sidewalk tags.",
    requirements:
      "Fair-use throttling, identifying User-Agent and X-Client-Id headers, distance caps on public demo hardware.",
    limitations:
      "Valhalla /trace_attributes does not expose OSM street-lighting lit tags as a standard edge attribute filter.",
  },
  {
    name: "Google Maps Platform Routes API v2 (Optional, Key-Gated)",
    org: "Google LLC",
    url: "https://developers.google.com/maps/documentation/routes",
    policyUrl: "https://cloud.google.com/maps-platform/terms",
    purpose:
      "Optional traffic-aware and pedestrian route provider (WALK, TWO_WHEELER, DRIVE) when GOOGLE_MAPS_API_KEY is configured server-side; evaluated by SafeRoute's own safety model.",
    requirements:
      "Server-side X-Goog-Api-Key only, strict X-Goog-FieldMask, visible 'Routing data © Google' attribution, and strict prohibition against caching Google route responses/polylines.",
    limitations:
      "Requires a configured API key and billing account; falls back gracefully to FOSSGIS Valhalla when unconfigured or unreachable. Not verified live unless GOOGLE_MAPS_API_KEY is provided.",
  },
  {
    name: "Overpass API (Optional Street Lighting Tag Query)",
    org: "OpenStreetMap Wiki / FOSSGIS",
    url: "https://wiki.openstreetmap.org/wiki/Overpass_API",
    policyUrl: "https://overpass-api.de/",
    purpose: "Tightly bounded bounding-box lookup of OSM highway ways tagged with lit=yes/no.",
    requirements:
      "Strict CPU/query quotas, unique User-Agent, tight bounding boxes, and timeout limits.",
    limitations:
      "Public Overpass instances may timeout under load (observed ConnectTimeoutError during smoke testing on 2026-11-29). When unreachable, lighting metadata remains explicitly 'unknown' and lowers coverage.",
  },
  {
    name: "Leaflet & React-Leaflet",
    org: "Leaflet Contributors",
    url: "https://leafletjs.com/reference.html",
    policyUrl: "https://react-leaflet.js.org/",
    purpose: "Client-side interactive slippy map rendering, route polylines, and custom SVG markers.",
    requirements: "BSD-2-Clause open-source license; mandatory tile attribution widget.",
    limitations: "Loaded dynamically client-side only.",
  },
];

export default function SourcesPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
      <header className="space-y-3 border-b border-[var(--sr-line)] pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sr-safe)]">
          Verified Technical Integrations
        </p>
        <h1 className="font-sr-display text-3xl font-semibold tracking-tight text-[var(--sr-ink)]">
          External Data Sources &amp; Attribution
        </h1>
        <p className="text-sm leading-relaxed text-[var(--sr-secondary)] sm:text-base">
          SafeRoute distinguishes live OpenStreetMap-derived services, user-submitted community
          observations, deterministic heuristic calculations, and explicit synthetic demonstration
          data. No unverified crime datasets or proprietary feeds are fabricated.
        </p>
      </header>

      <div className="space-y-4">
        {SOURCES.map((src) => (
          <article
            key={src.name}
            className="rounded-2xl border border-[var(--sr-line)] bg-[var(--sr-card)] p-6 shadow-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-[var(--sr-ink)]">
                  <Server className="h-4 w-4 text-[var(--sr-safe)]" aria-hidden="true" />
                  {src.name}
                </h2>
                <p className="text-xs font-medium text-[var(--sr-muted)]">{src.org}</p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <a
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--sr-line)] px-2.5 py-1 font-medium text-[var(--sr-safe)] hover:bg-[var(--sr-safe-soft)]"
                >
                  Docs <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
                <a
                  href={src.policyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--sr-line)] px-2.5 py-1 font-medium text-[var(--sr-secondary)] hover:bg-[var(--sr-panel)]"
                >
                  Policy <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>

            <dl className="mt-4 grid gap-3 text-xs leading-relaxed sm:grid-cols-3">
              <div>
                <dt className="font-semibold text-[var(--sr-ink)]">Purpose</dt>
                <dd className="mt-0.5 text-[var(--sr-secondary)]">{src.purpose}</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--sr-ink)]">Policy &amp; Attribution</dt>
                <dd className="mt-0.5 text-[var(--sr-secondary)]">{src.requirements}</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--sr-ink)]">Known Limitations</dt>
                <dd className="mt-0.5 text-[var(--sr-secondary)]">{src.limitations}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>

      <section className="rounded-2xl border border-[var(--sr-line)] bg-[#14161B] p-6 text-slate-200 dark:bg-[var(--sr-card)]">
        <h2 className="flex items-center gap-2 text-base font-bold text-white">
          <Globe className="h-4 w-4 text-teal-300" aria-hidden="true" />
          Data Provenance Tiers in SafeRoute UI
        </h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-300">
          <li>
            <strong>Live External Data:</strong> Real-time responses from Nominatim, FOSSGIS OSRM
            routed-foot, and Valhalla trace_attributes (plus Overpass when reachable).
          </li>
          <li>
            <strong>User-Submitted Community Data:</strong> Stored in PostgreSQL with{" "}
            <code className="font-mono text-teal-300">source=COMMUNITY</code> and explicitly badged{" "}
            <em>&ldquo;Community-reported · Unverified&rdquo;</em>.
          </li>
          <li>
            <strong>Heuristic Calculations:</strong> Deterministic segment scores &amp; coverage
            percentages calculated locally by SafeRoute&apos;s scoring module.
          </li>
          <li>
            <strong>Synthetic Demonstration Data:</strong> Seeded records marked{" "}
            <code className="font-mono text-amber-300">isDemo=true</code> and synthetic corridor
            graph paths, isolated behind Demonstration Mode.
          </li>
        </ul>
      </section>
    </div>
  );
}
