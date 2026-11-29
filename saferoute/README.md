# SafeRoute — Safer Journeys, Stronger Communities

**Problem Statement:** PS 01  
**Team Name:** Derek.exe  
**Team Member:** Bishal Saha

SafeRoute is a map-first, evidence-aware pedestrian journey planning and community safety platform. Instead of optimizing strictly for travel time or distance, SafeRoute compares pedestrian route alternatives using retrieved OpenStreetMap infrastructure context, community-submitted safety observations, separated data-coverage visibility, and privacy-conscious revocable journey sharing.

> **Important Safety & Data Disclaimer:**  
> No route can be guaranteed safe. SafeRoute does **not** predict crime, dispatch emergency services, or possess complete real-time safety data everywhere. All route ratings are deterministic heuristic decision-support estimates based only on available inputs. Absence of community reports does not indicate absence of risk.

---

## Implemented Features

1. **Public Landing & Transparency Pages (`/`, `/methodology`, `/sources`, `/privacy`)**
   - Explains route comparison, community reporting, explainable scoring, and journey sharing with explicit disclaimers and verifiable external source documentation.
2. **Authentication & Role-Based Authorization (`/auth`, `/api/auth/*`)**
   - Sign up, sign in, and sign out with `bcryptjs` password hashing (12 rounds), generic auth failure messages, and SHA-256 hashed opaque HTTP-only session cookies.
   - Server-side ownership and role checks (`USER`, `MODERATOR`, `ADMIN`).
3. **Map-First Multi-Mode Journey Planner (`/planner`, `/api/geocode/search`, `/api/routes/plan`)**
   - Search-on-submit geocoding via Nominatim (complying with 1 req/sec rate limiting and no autocomplete), browser geolocation (`"Use my location"`), map click selection, origin/destination swap, travel mode selection (**Walking**, **Two-Wheeler**, **Driving**), daytime/nighttime context, and route priority (`Fastest`, `Balanced`, `Lower modeled exposure`).
   - Configurable routing via optional **Google Maps Routes API v2** (`GOOGLE_MAPS_API_KEY`, never cached per Google Terms) or open-source **FOSSGIS Valhalla** (primary fallback, supporting `pedestrian`, `motorcycle`, and `auto`) + **FOSSGIS OSRM `routed-foot`** (`walk` secondary fallback), enriched with Valhalla `/trace_attributes` and bounded Overpass lighting queries (`"unknown"` fallback when unreachable).
   - Synchronized Leaflet map highlighting route segments by modeled exposure and missing infrastructure coverage, clearly displaying walking/travel duration, distance, average speed, and routing provider attribution.
4. **Explainable Segment-Based Safety Model (`lib/safety/`)**
   - Deterministic `<= 80m` segment evaluator separating **Modeled Exposure Index** from **Data Coverage %** (`65%` OSM infrastructure + `35%` lighting tags).
   - Distance threshold (`150m`), category-specific half-life freshness decay, bounded peer confirmations, exclusion of `RESOLVED`/`HIDDEN`/`REJECTED`/expired reports, and a `"Limited information"` gate when coverage is sparse.
5. **Community Safety Observations & Moderation (`/planner`, `/moderation`, `/api/reports/*`, `/api/moderation/*`)**
   - Geotagged observations labeled **`Community-reported · Unverified`** by default, PII/contact filtering, unique per-user `"Still present"` confirmations, owner resolution/deletion, and a moderator-only queue recording decisions in an immutable `ModerationAction` audit table.
6. **Privacy-Conscious Journey Sharing & SOS (`/planner`, `/share/[token]`, `/api/journeys/*`, `/api/shared/journeys/[token]`)**
   - Revocable, expiring 256-bit share tokens stored only as SHA-256 hashes.
   - Read-only public status page (`/share/[token]`) polling updates without exposing owner email, ID, or unrelated journeys.
   - Check-in, ETA extension, safe completion, revocation, opt-in live GPS (`watchPosition` with stale-location indicators), and a two-step SOS state with clear non-dispatch emergency disclosures.
7. **Deterministic Demonstration Mode (`/planner?mode=demo`)**
   - Explicitly labeled synthetic corridor graph (`demo-synthetic-graph`) and seeded synthetic reports (`isDemo=true`), strictly isolated from live community reports by default.

---

## Technology Stack

- **Framework:** Next.js `16.4.6` (App Router, TypeScript strict mode, Turbopack)
- **UI & Styling:** React `19.3.0`, Tailwind CSS `4.3.3`, Lucide icons
- **Interactive Maps:** Leaflet `1.9.4`, React-Leaflet `5.0.0` (loaded dynamically client-side)
- **Database & ORM:** PostgreSQL `18.4` (local) / `16+` (Docker), Prisma `6.19.3`
- **Validation & Security:** Zod `4.6.7`, `bcryptjs`, SHA-256 session & share tokens, same-origin CSRF checks, security headers & CSP
- **Testing:** Vitest `5.1.2`, Playwright `1.65.1`, ESLint, `tsc --noEmit`

---

## Prerequisites

- **Node.js** `>= 20` (verified on `v24.15.0`) and **npm**
- **PostgreSQL** `>= 15` (via Docker Compose using `docker-compose.yml`, a managed PostgreSQL database, or a local PostgreSQL installation)

---

## Installation & Setup

### 1. Install dependencies
```bash
cd saferoute
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in your PostgreSQL connection string and a random `AUTH_SECRET`:
```bash
cp .env.example .env
```
Generate a secret:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Start PostgreSQL & run migrations
If using Docker Compose:
```bash
docker compose up -d
npx prisma migrate deploy
```
*(In local development environments without Docker, this workspace uses a project-local PostgreSQL 18 cluster initialized in `.pgdata/` on `127.0.0.1:55432`, configured in `.env`.)*

### 4. Seed development demonstration data (dev only)
Set `SEED_DEMO_PASSWORD` in `.env` for local development, then run:
```bash
npx prisma db seed
```
This idempotently creates explicitly marked `isDemo=true` synthetic demonstration reports plus two **development-only** test accounts (`demo-commuter@saferoute.local` and `demo-moderator@saferoute.local`). Never run this against production.

---

## Running & Testing

### Development server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### Production build & start
```bash
npm run build
npm run start
```

### Verification & test commands
```bash
npm run typecheck          # TypeScript strict check
npm run lint               # ESLint checks
npm run test:unit          # Vitest unit tests (safety scoring, geometry, state machine)
npm run test:integration   # Vitest API integration tests (requires TEST_DATABASE_URL -> saferoute_test)
npm run test:e2e           # Playwright E2E browser tests (Chrome)
```

---

## Project Structure

```text
saferoute/
├── app/
│   ├── api/                 # JSON route handlers (auth, geocode, routes, reports, moderation, journeys, shared)
│   ├── auth/                # Sign in & sign up UI
│   ├── methodology/         # Scoring model documentation page
│   ├── moderation/          # Moderator-only queue & audit view
│   ├── planner/             # Map-first route planner, reports & journey workspace
│   ├── privacy/             # Privacy, retention & emergency limitations page
│   ├── share/[token]/       # Public read-only shared journey view
│   ├── sources/             # External data sources & attribution page
│   └── page.tsx             # Landing page
├── components/
│   ├── map/                 # Client-side Leaflet map renderer
│   ├── moderation/          # Moderator console UI
│   ├── planner/             # Planner, reports & journey sharing panels
│   └── share/               # Shared journey viewer
├── lib/
│   ├── api/                 # Error formatting, CSRF & server auth guards
│   ├── auth/                # Password hashing, session management & CSRF
│   ├── db/                  # Prisma singleton
│   ├── integrations/        # Nominatim, OSRM routed-foot, Valhalla, Overpass & Demo graph
│   ├── journeys/            # Journey state machine, token hashing & freshness helpers
│   ├── rate-limit/          # Sliding-window rate limiter
│   ├── safety/              # Geometry, heuristic weights & deterministic route scorer
│   └── validation/          # Zod schemas & PII filters
├── prisma/                  # Schema, SQL migrations & resettable demo seed
├── tests/                   # Unit, integration & Playwright E2E suites
└── docs/                    # Architecture, safety model, data sources, testing, deployment & demo script
```

---

## Known Limitations

- Public OpenStreetMap/FOSSGIS community servers enforce ~1 req/sec limits and have no uptime SLA.
- Public Overpass servers (`overpass-api.de`) timed out during verification; when unreachable, street lighting tags remain explicitly `unknown` and reduce `coveragePercent`.
- Google Maps Platform Routes API v2 is implemented behind `GOOGLE_MAPS_API_KEY` (verified with mocked API unit/integration tests); live Google API calls are not active until a valid key is supplied, in which case SafeRoute automatically falls back to FOSSGIS Valhalla.
- Browser background throttling can interrupt `navigator.geolocation.watchPosition` updates when a phone screen locks or tabs go inactive.
- Triggering SOS updates the shared link status only—SafeRoute does **not** automatically contact police or dispatch services, and share links do not send SMS/email automatically.
- Rate limiting is in-memory and single-instance only.

---

## Documentation Index

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Explainable Safety Model](docs/SAFETY_MODEL.md)
- [External Data Sources & Verification](docs/DATA_SOURCES.md)
- [Testing & Verification Report](docs/TESTING.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Hackathon Demo Script](docs/HACKATHON_DEMO.md)
