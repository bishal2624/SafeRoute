# SafeRoute Deployment Guide

## 1. Prerequisites
- Node.js `>= 20` (developed and verified on Node `v24.15.0`)
- Managed PostgreSQL `>= 15` (e.g., Neon, Supabase, RDS, or self-hosted PostgreSQL)
- HTTPS domain termination (required by modern browsers for `navigator.geolocation` and `Secure` session cookies)

## 2. Environment Configuration
Copy `.env.example` to `.env` (or configure secrets in your hosting provider) and set:
- `APP_URL` and `NEXT_PUBLIC_APP_URL` to your exact HTTPS origin (e.g., `https://saferoute.example.com`).
- `DATABASE_URL` pointing to your managed PostgreSQL instance.
- `AUTH_SECRET` to a cryptographically random 64+ hex character secret.
- `OSM_USER_AGENT` with a real application name and maintainer contact email.
- **Optional Google Maps Routes API v2:** Set server-side `GOOGLE_MAPS_API_KEY` (never `NEXT_PUBLIC_*`) and `ROUTING_PROVIDER="auto"` (or `"google"`) to enable Google `WALK` / `TWO_WHEELER` / `DRIVE` routing. SafeRoute intentionally bypasses `CachedProviderResponse` for Google Maps responses to comply with Google Maps Platform caching terms.
- **Production Map/Routing Providers:** Public FOSSGIS/OSM community endpoints (`nominatim.openstreetmap.org`, `routing.openstreetmap.de`, `valhalla1.openstreetmap.de`, `tile.openstreetmap.org`, `overpass-api.de`) do **not** provide a production SLA and enforce ~1 req/sec limits. For real production traffic, configure `GOOGLE_MAPS_API_KEY` and/or self-hosted OSRM/Valhalla/Nominatim instances via `NOMINATIM_BASE_URL`, `OSRM_FOOT_BASE_URL`, `VALHALLA_BASE_URL`, and `NEXT_PUBLIC_TILE_URL_TEMPLATE`.
- Set `ENABLE_DEMO_MODE="false"` and `NEXT_PUBLIC_ENABLE_DEMO_MODE="false"` if disabling synthetic demo data in production, and **do not** run `prisma db seed` against production databases.

## 3. Database Migration & Build Commands
```bash
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
npm run start
```

> **Managed PostgreSQL & Serverless Notes:**
> - Always run `npx prisma migrate deploy` against your production `DATABASE_URL` before serving traffic. If tables are missing (`P2021`), `GET /api/health` returns `503` with `{"status":"degraded","database":"schema_not_migrated"}` and signup/auth writes will fail cleanly without creating partial records.
> - Managed providers (Neon, Supabase, Render, Railway, RDS) typically require TLS (`?sslmode=require`). If using a connection pooler / PgBouncer transaction pooler, append `?pgbouncer=true` to `DATABASE_URL`.

## 4. Production Considerations
- **Rate Limiting:** `lib/rate-limit/limiter.ts` uses an in-memory sliding window suitable for single-instance servers. For horizontally scaled or serverless deployments, replace it with Redis/Upstash-backed distributed rate limiting.
- **Background Cleanup:** `JourneyLocation` retention pruning currently runs on write (`POST /api/journeys/[id]/location`). In production, add a scheduled cron job (e.g., hourly) deleting `JourneyLocation` rows older than `JOURNEY_LOCATION_RETENTION_HOURS`, expired `Session` rows, and expired `CachedProviderResponse` rows.
- **Backups & Retention:** Enable automated daily PostgreSQL snapshots and honor account/journey deletion requests cleanly via cascading foreign keys (`onDelete: Cascade`).
- **Deployment Status:** This repository has been built and verified locally; it has not been deployed to a live cloud host in this session.
