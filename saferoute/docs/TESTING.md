# SafeRoute Testing & Verification Report

This document summarizes all automated checks, integration tests, end-to-end browser verification, and external service smoke tests executed against the final codebase on **2026-11-29**.

---

## 1. Commands & Final Verification Outcomes

| Gate | Command | Outcome | Notes |
| --- | --- | --- | --- |
| **TypeScript Strict Check** | `npm run typecheck` (`tsc --noEmit`) | **Passed** | 0 errors across app, API handlers, UI showcase, lib, and tests. |
| **ESLint** | `npm run lint` (`eslint`) | **Passed** | 0 errors (3 non-blocking upstream warnings inside copy-pasted `components/ui/goride.tsx`). |
| **Unit Tests** | `npm run test:unit` (`vitest run tests/unit`) | **Passed (27/27)** | `routing-and-google.test.ts` (9 tests), `safety-model.test.ts` (11 tests), and `schemas-and-journeys.test.ts` (7 tests). |
| **API Integration Tests** | `npm run test:integration` (`vitest run tests/integration`) | **Passed (5/5)** | Executed against isolated PostgreSQL `saferoute_test` DB with mocked `next/headers` cookie store and mocked `fetch` for Google Routes API & provider-failure tests. |
| **Production Build** | `npm run build` (`next build`) | **Passed** | Compiled cleanly with Turbopack (`next 16.4.6`) across 22 routes (`/showcase` redirects to `/`). |
| **End-to-End Browser Tests** | `npm run test:e2e` (`playwright test --reporter=list`) | **Passed (4/4)** | Ran against live production server (`npm run start`) in desktop Chrome and `360x780` mobile viewport (`13.7s` total); 0 uncaught console/page errors. |
| **Seed Script & Migrations** | `npx prisma migrate deploy` & `npx prisma db seed` | **Passed** | Applied `20261129082510_init` cleanly to `saferoute` and `saferoute_test`; seeded 5 synthetic demo reports + 2 dev-only accounts. |

---

## 2. Test Coverage Summary (Actual Executed Tests)

### Unit Tests (`tests/unit/`)
- **Routing Providers, Speeds, Sidewalk Accounting & Safest Priority (`routing-and-google.test.ts`):** Google Routes v2 request construction (`WALK`, `TWO_WHEELER`, `DRIVE`, conditional `TRAFFIC_AWARE`, field mask), API key header isolation, missing-key/auth/429 graceful errors, Valhalla mode mapping, mapped footway/crossing accounting (`isPedestrianWay`), `Safest` ranking by lowest modeled exposure + travel-time tie-breaking on similar exposure + `LIMITED_INFORMATION` ordering + uncertainty disclosures.
- **Geometry & Polyline Decoding (`safety-model.test.ts`):** Haversine distance, point-to-segment projection, Valhalla `polyline6` decoding, and deterministic `<= 80m` segment splitting.
- **Safety Scoring Engine (`safety-model.test.ts`):** Missing-data `LIMITED_INFORMATION` behavior, 150m report distance boundary, exclusion of `RESOLVED`/`HIDDEN`/`REJECTED`/expired reports, exponential freshness half-life decay, OSM sidewalk/lighting adjustments, route-length distance weighting, and strict determinism.
- **Validation, State Machine & Auth Helpers (`schemas-and-journeys.test.ts`):** Rejection of PII/phone/email patterns in report descriptions, password validation, email normalization, 256-bit share token SHA-256 hashing, SOS/check-in/safe-completion transitions, overdue/expired resolution, 5-minute stale location evaluation, and owner/moderator role checks.

### Integration Tests (`tests/integration/api.test.ts`)
- Sign-up, sign-in, sign-out, and constant generic failure message (`401`) for nonexistent vs. wrong-password logins.
- Unauthenticated report rejection (`401`), PII rejection (`400`), report creation (`201`) & retrieval (`200`), non-owner `PATCH`/`DELETE` rejection (`403`), unique per-user report confirmation (`409` on duplicate), moderator-only access (`403` for user, `200` + `ModerationAction` audit entry for moderator), and report resolution.
- Google Routes API v2 non-caching enforcement (zero `CachedProviderResponse` writes), missing-key fallback to Valhalla, and isolated `travelMode` OSM cache keys (`v2:walk`, `v2:two_wheeler`, `v2:drive`).
- Demonstration Mode synthetic route planning (`demo-synthetic-graph`) and honest failure (`502`) when live routing providers fail (no synthetic straight-line fallback).
- Journey creation (`201`, hashed token verification), invalid location rejection (`400`), stale ping detection, SOS trigger/cancel, unauthenticated read-only `/api/shared/journeys/[token]` omitting owner identity, private journey denial (`404` to non-owner), check-in, safe completion (`COMPLETED_SAFE`), and share revocation (`410` afterward).

### End-to-End Browser Tests (`tests/e2e/saferoute.spec.ts`)
1. **Full Workflow (`5.4s`):** Landing page (`/`) → `/planner?mode=demo` → sign up via `/auth` → plan & compare demo routes → inspect exposure & coverage breakdown → submit a safety observation → re-plan routes → start a journey → open `/share/[token]` in a separate unauthenticated browser context → trigger SOS & verify guest page updates → cancel SOS, check in, mark safe → revoke share link & verify guest sees unavailable → visit `/methodology`, `/sources`, `/privacy`, `/moderation` (403) → resize to `360x780` mobile viewport and assert zero horizontal overflow and zero uncaught console/page errors.
2. **Live OSM Multi-Mode Route Verification (`3.2s`):** Verified `/planner` in `Live OSM` mode retrieves real `Walking` (`4.xx km`, ~51 min) and `Two-Wheeler` (`5.xx km`, 14–19 min) routes on the Pune Fergusson College Rd ↔ Pune Junction corridor via FOSSGIS Valhalla.
3. **Redesigned SafeRoute Hero & Planner Navigation Flow (`759ms`):** Verified `/` renders the SafeRoute warm paper street-atlas hero (`Every journey deserves`), interactive corridor phone preview (`Safest` vs `Shortest`, `Illustrative Preview` label, zero GoRide branding), `/showcase` → `/` redirect, mobile (`360x780`) zero overflow, and `Plan a Safe Route` → `/planner` flow.
4. **Safest Route Priority & Priority Switching (`630ms`):** Verified Route Priority options (`Safest`, `Balanced`, `Lower modeled exposure`, `Fastest`), switching from `Fastest` to `Safest`, recommendation banner (`Safest available option · Lowest modeled exposure`, exposure score, coverage, `Why selected:`, uncertainty disclaimer), and mobile responsiveness (`360x780`, zero horizontal overflow).

---

## 3. External Service Connectivity During Verification (2026-11-29)

- **Reachable & Verified:**
  - `https://nominatim.openstreetmap.org/search` (`HTTP 200`, verified directly and through `searchGeocode()`).
  - `https://routing.openstreetmap.de/routed-foot/route/v1/foot/...` (`HTTP 200`, verified directly and in Playwright E2E live test).
  - `https://valhalla1.openstreetmap.de/route` and `/trace_attributes` (`HTTP 200`, verified directly and during live route planning).
  - `https://tile.openstreetmap.org/{z}/{x}/{y}.png` (`HEAD HTTP 200`).
- **Unreachable / Timed Out:**
  - `https://overpass-api.de/api/interpreter` and `https://overpass.private.coffee/api/interpreter` timed out (`UND_ERR_CONNECT_TIMEOUT`). SafeRoute's Overpass adapter degrades gracefully, leaving lighting tags as `"unknown"` and reporting `lightingCoveragePercent = 0%`.

---

## 4. Untested / Manually Unexercised Scenarios

- **Live device GPS (`navigator.geolocation.watchPosition`) on physical mobile hardware & background throttling:** Tested server-side location validation, retention pruning, and stale calculation; physical mobile browser background sleep behavior was not exercised on a physical phone and is documented as a limitation.
- **Moderator UI interactive queue in Playwright:** Moderator API authorization and audit creation are verified in `tests/integration/api.test.ts`, and non-moderator UI restriction (`403`) is verified in Playwright; full browser click-through of `/moderation` with a seeded moderator login was not added as a separate E2E spec.
- **Live Overpass lighting enrichment:** Not observed live due to Overpass upstream connection timeouts in this network environment; evaluated in unit tests with explicit synthetic `lit=yes/no` inputs.
- **Live Google Maps Routes API v2 requests:** Implemented in `lib/integrations/routing/google-routes.ts` and verified in mocked unit/integration suites; NOT exercised against live Google endpoints because `GOOGLE_MAPS_API_KEY` is not set in `.env`.
- **Cloud production deployment & Docker Compose run:** Docker is not installed in this workspace environment; PostgreSQL `18.4` was initialized and verified locally on `127.0.0.1:55432` instead.
