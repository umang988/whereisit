# 0004. Database: PostgreSQL with PostGIS

Date: 2026-12-13   Status: Accepted (founder approved building on the proposed stack)

## Context
Nearly every feature is location-based: localities, places, "within 3 km", the nearest suggestion. The credits ledger needs real transactions.

## Decision
PostgreSQL with PostGIS (pg_trgm added when search needs it). Locally: Docker (`docker compose up -d db`) or, without Docker, PGlite (Postgres compiled to WebAssembly) with its PostGIS extension served over the Postgres protocol (`npm run db:dev`). API tests run against PGlite, so they need no database server.

## Consequences
- One database for geo queries, search and money.
- PGlite's PostGIS support is experimental: development and tests only. Production uses managed Postgres (RDS in Mumbai, ADR-013).
- PGlite has a single session underneath: use one pooled connection with it, and run integration test files one at a time.
