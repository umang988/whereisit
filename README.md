# WhereIsIt

Ask people nearby where to find things and services in a new city. Product and plan: [docs/product/PRD.md](docs/product/PRD.md). Build plan and session log: [docs/pm/BUILD-SESSIONS.md](docs/pm/BUILD-SESSIONS.md).

## Projects

| Path | What it is |
|---|---|
| `apps/app` | Ionic Angular client for web, Android and iOS (shell from session S02) |
| `apps/console` | Angular web console: business portal and admin |
| `apps/api` | NestJS API, Drizzle ORM, PostgreSQL + PostGIS |
| `libs/shared/models` | Types and Zod schemas shared by all projects |

## Setup

Requires Node 26 (npm 11).

```bash
npm ci
cp .env.example .env
```

### Local database (pick one)

- **Docker:** `docker compose up -d db`, then set `DB_POOL_MAX=10` in `.env`.
- **No Docker:** `npm run db:dev` in its own terminal. It runs PGlite (Postgres compiled to WebAssembly) with PostGIS and keeps data in `.data/pglite`. PostGIS in PGlite is experimental: fine for development, never for production. Keep `DB_POOL_MAX=1`.

Then create the tables and load development data (a stand-in city, Pune, until the launch city is chosen):

```bash
npm run db:migrate
npm run db:seed
```

### Run

```bash
npm run start:api       # http://localhost:3000/api/health
npm run start:app       # http://localhost:4200 (proxies /api to the API)
npm run start:console   # http://localhost:4300
```

## Checks

```bash
npm run verify          # lint, type-check, test and build every project (same as CI)
```

API tests start their own embedded Postgres + PostGIS, so they need no database running.

## Database changes

Edit the schema in `apps/api/src/db/schema/`, then `npm run db:generate` to write a migration to `apps/api/drizzle/`, review the SQL, and `npm run db:migrate`.
