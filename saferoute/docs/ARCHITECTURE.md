# SafeRoute Architecture Overview

## 1. System Overview
SafeRoute is a full-stack Next.js (App Router, TypeScript strict mode) web application backed by PostgreSQL and Prisma ORM, with a client-side Leaflet map and server-side adapters for OpenStreetMap-derived services.

```
[Browser / Mobile (Leaflet Map + React UI)]
        │  HTTPS / Same-Origin JSON APIs
        ▼
[Next.js App Router & Route Handlers (/api/*)]
   ├─ Auth & Sessions (bcryptjs + SHA-256 opaque HTTP-only cookies)
   ├─ Input Validation (Zod) + Same-Origin CSRF + Rate Limiter
   ├─ Deterministic Safety Engine (lib/safety/scoring.ts)
   ├─ Journey & Revocable Share Engine (lib/journeys/state-machine.ts)
   └─ Provider Adapters (server-side only; OSM cached in PostgreSQL, Google Routes uncached)
        ├─ Nominatim Geocoder (search-on-submit)
        ├─ Google Maps Routes API v2 (optional WALK / TWO_WHEELER / DRIVE via GOOGLE_MAPS_API_KEY)
        ├─ FOSSGIS Valhalla (primary OSM fallback: pedestrian / motorcycle / auto + trace_attributes)
        ├─ FOSSGIS OSRM routed-foot (secondary walking fallback)
        ├─ Overpass API (optional bounded lit tags, unknown fallback)
        └─ Synthetic Demonstration Graph (offline / demo mode)
        │
        ▼
[PostgreSQL (Prisma ORM)]
  Users, Sessions, SafetyReports, ReportConfirmations,
  ModerationActions, Journeys, JourneyShares, JourneyLocations,
  CachedProviderResponses
```

## 2. Module Responsibilities
- `app/` — Pages (`/`, `/planner`, `/auth`, `/share/[token]`, `/moderation`, `/methodology`, `/sources`, `/privacy`) and JSON Route Handlers under `/api/*`.
- `components/map/` — Client-side Leaflet map (`SafeRouteMap.tsx`) dynamically imported with `{ ssr: false }`. Renders route segments colored by modeled exposure and missing-data status, custom SVG pins, and mandatory OpenStreetMap attribution.
- `components/planner/` — Planner workspace (`PlannerWorkspace.tsx`), community reports panel (`ReportsPanel.tsx`), and journey/SOS manager (`JourneyPanel.tsx`).
- `lib/auth/` — Password hashing (`password.ts`), opaque cookie session management (`session.ts`), and same-origin checks (`csrf.ts`).
- `lib/safety/` — Deterministic geometry utilities (`geometry.ts`), heuristic weight table (`weights.ts`), and segment-based scoring engine (`scoring.ts`).
- `lib/integrations/` — Server-side adapters for Nominatim, FOSSGIS OSRM `routed-foot`, FOSSGIS Valhalla, Overpass API, synthetic demo routing, and PostgreSQL response caching.
- `lib/journeys/` — Journey state transitions, high-entropy share token hashing, overdue/expiry resolution, and location freshness evaluation.
- `lib/rate-limit/` — Sliding-window in-memory rate limiter (single-node; swap for Redis in multi-instance production).

## 3. Request Flow (Route Planning)
1. User submits origin/destination search (`POST /api/geocode/search`) or selects coordinates on the map.
2. Client sends `POST /api/routes/plan` with `origin`, `destination`, `departureContext`, `preference`, and `mode` (`live` vs `demo`).
3. Server validates input via Zod, applies rate limiting, and routes through either the configured live pedestrian provider (`osrm-foot`, falling back to `valhalla` on provider timeout/error) or the explicit `demo-synthetic-graph` in Demonstration Mode.
4. For live routes, the server queries Valhalla `/trace_attributes` for road class, use, and sidewalk tags, plus tightly bounded Overpass lighting tags (leaving lighting `"unknown"` if Overpass is unreachable).
5. Server queries active non-expired `UNVERIFIED` reports within the route bounding box (filtering `isDemo` strictly by mode).
6. `evaluateRouteSafety()` segments each route (`<= 80m`), computes distance-weighted exposure and separate data coverage, and `rankEvaluatedRoutes()` ranks candidates by the user's preference (`safest`, `balanced`, `lower_exposure`, `fastest`). In `safest` mode, candidates are prioritized by lowest modeled exposure (using travel time as a secondary tie-breaker within similar exposure bands, preferring evidenced corridors over `LIMITED_INFORMATION`, and surfacing explicit incomplete-data disclosures).

## 4. Authentication & Authorization Design
- Passwords are hashed using `bcryptjs` (12 salt rounds).
- Sessions use 32-byte cryptographically random tokens stored hashed (SHA-256) in `Session` and set via `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies.
- Failed sign-ins return a constant generic message (`"Invalid email or password."`).
- Authorization checks run on the server:
  - Creating/confirming reports and journeys requires a valid session.
  - Editing/deleting/resolving reports verifies `authorId === user.id` or `MODERATOR`/`ADMIN` role.
  - Moderation endpoints (`/api/moderation/*`) enforce `MODERATOR` or `ADMIN` role and write immutable audit rows in `ModerationAction`.
  - Private journey endpoints verify `journey.ownerId === user.id`.

## 5. Journey-Sharing State Machine & Fallback Behavior
- States: `ACTIVE`, `OVERDUE`, `SOS`, `COMPLETED_SAFE`, `EXPIRED`, `CANCELLED`, `REVOKED`.
- Share tokens are 256-bit random strings; only SHA-256 `tokenHash` is persisted in `JourneyShare`.
- `GET /api/shared/journeys/[token]` strictly omits owner email, user ID, and unrelated journeys, returning HTTP `410` once expired or revoked.
- Location pings older than `JOURNEY_LOCATION_RETENTION_HOURS` (default 48h) are pruned on write.
- Failure behavior: If live geocoding or routing fails, SafeRoute returns explicit error codes (`429`, `502`, `504`, `404`) and never silently draws a straight line as navigable directions.
