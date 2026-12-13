# WhereIsIt - Build sessions

The build is split into sessions. Each session is one Claude Code conversation that ends with working, tested software. A session is smaller than a sprint, so that it fits comfortably in one conversation and can be reviewed in one sitting.

**To start a session**, open a new conversation in this folder and say:
> Run session S0N from docs/pm/BUILD-SESSIONS.md

## Protocol for every session

1. **Start:** read `CLAUDE.md`, this file (the session's scope and the log of earlier sessions), the PRD stories it lists, and the architecture sections it touches. Run `npm run verify` and check that `git status` is clean, so you start from green.
2. **Build** in vertical slices: database, API, client and tests together. API logic gets unit tests; database queries get integration tests against embedded Postgres (PGlite + PostGIS, no Docker needed). New screens are checked against the ui-ux-design skill's checklists.
3. **Finish:** `npm run verify` is green (lint, test, build), story statuses are updated in `docs/pm/BACKLOG.md`, and a short entry goes into the session log below: what was built, decisions made, anything left over, and what the next session needs to know.
4. **Commit** at the end of the session, if the founder has approved commits.

Stay inside the session's scope. Bugs or ideas outside it go into the log as follow-ups instead of being fixed on the side.

## Release 1: community MVP

| Session | Scope | Stories | Done when |
|---|---|---|---|
| **S01 Foundations** | Nx workspace; `app` (Ionic Angular), `console` (Angular), `api` (NestJS); `shared-models` library; Drizzle with Postgres and PostGIS; Docker Compose plus a no-Docker local database; configuration with validation; health check; city, locality and category read API with a development seed; CI workflow; git repository | FND-01, FND-03, FND-04 (dev seed) | `npm run verify` green; the API answers `/api/health` and `/api/cities` against the local database |
| **S02 App shell** | Design tokens mapped to Ionic (placeholder values until the visual identity exists); 5-tab navigation; city and locality picker (GPS or manual); browsing without an account; typed API client; Capacitor Android and iOS projects; deep links | FND-02, FND-05, AUTH-01 | The app runs in the browser and opens on an Android emulator; a locality can be picked |
| **S03 Auth API** | `users`, `user_identities`, `auth_sessions`, `otp_challenges`; email codes (SES adapter, plus a console adapter for development); Google and Apple token checks; JWT plus rotating refresh tokens; role guards; rate limits | AUTH-02 (API), AUTH-06, AUTH-07 | Sign-in works end to end through the API in tests, including refresh-token reuse detection |
| **S04 Auth in the app, profile, phone check** | Sign-in screens; social login plugin; secure token storage; refresh interceptor; deferred sign-in that resumes the action; profile; phone check with a WhatsApp adapter (console adapter in development); acceptance of terms | AUTH-02 (client), AUTH-03, AUTH-08, MOD-05 | A person can sign in on the web and Android, edit a profile, and verify a phone |
| **S05 Requests and media** | Requests; category suggestion from synonyms; rate limits and content checks; presigned uploads (S3/MinIO, or local disk without Docker); EXIF stripping; Ask and request detail screens | ASK-01, ASK-04 | A signed-in person can post a request with a photo and see it in their locality |
| **S06 Places and map** | Places; adding an unlisted place with a MapLibre pin; duplicate detection (name similarity within 100 m); place page | PLACE-01, PLACE-02, PLACE-03 | Places can be added without duplicates and viewed |
| **S07 Suggestions and trust** | Suggestions with "how do you know" and connection disclosure; weighted votes; trust line; "Can you help?" feed | ANS-01..04, REP-02, FEED-01 | A request shows ranked suggestions with trust lines |
| **S08 Worker, notifications, outcomes** | Redis + BullMQ worker; devices; push senders (FCM, APNs, Web Push; logged in development); matching nearby helpers with radius widening; outcome loop; reputation events; vote weighting; notification preferences | NOTIF-01, 02, 03, 05, ANS-05, REP-01, REP-04 v1, AUTH-05 | Posting a request notifies matching helpers; an outcome updates place confirmations and reputation |
| **S09 Moderation and admin** | Reports and blocks; moderation queue; audit log; automatic content checks; console admin area; managing cities, localities and categories | MOD-01..03, ADMIN-01 | A moderator can act on reports in the console, and every action is logged |
| **S10 Search, activity, account lifecycle** | Search (full text plus typo tolerance); my activity; edit, close, mark found; account deletion and anonymisation | FEED-02, FEED-03, ASK-03, AUTH-04 | Search finds requests and places; a deleted account leaves no personal data |
| **S11 Beta hardening** | Should items (ASK-02, ANS-06, FEED-04, NOTIF-04, ADMIN-02, ASK-05); accessibility and performance pass; Sentry and analytics; store preparation | BETA-01..03 plus the Should items | Ready for TestFlight and Play closed testing |

## Release 2: vendor monetisation

| Session | Scope | Stories |
|---|---|---|
| **S12 Business onboarding** | Console business area; sign-up and verification queue; claiming a place; business profile; verified badge; per-request switch for business responses | CON-01, VEND-01..04, PLACE-05, ASK-06 |
| **S13 Billing** | Plans; Razorpay orders, subscriptions and webhooks; credits ledger; GST invoices; nightly reconciliation; refunds | BILL-01, BILL-02, BILL-07 |
| **S14 Leads and promotions** | Lead inbox and responses; sponsored posts with review and pacing; sponsored slots in the feed; demand insights; business analytics | BILL-03..06, FEED-05 |

Release 3 sessions are planned when R2 is done, from the R3 rows in the backlog.

## Session log

(Each session appends an entry here: date, what was built, decisions, leftovers, notes for the next session.)

### S01 Foundations: 2026-12-13, done

**Built**
- Nx 24 workspace (classic layout): `apps/app` (Angular 22, placeholder page; Ionic arrives in S02), `apps/console` (Angular 22, placeholder), `apps/api` (NestJS 12), `libs/shared/models` (DTOs and Zod schemas).
- Database: Drizzle ORM, PostgreSQL + PostGIS. Migrations `0000_enable_postgis` and `0001_geo_and_catalog` (cities, localities with boundaries, categories with synonyms). UUID v7 ids generated in the app. `geoPoint` and `multiPolygon` column types (`apps/api/src/db/schema/columns.ts`).
- Development seed: Pune as a stand-in city, 10 localities with approximate circular boundaries, 23 categories with Hindi/Hinglish synonyms. Idempotent.
- API: validated environment (Zod, `apps/api/src/config/env.ts`), helmet, CORS allowlist, `/api` prefix, shutdown hooks. Endpoints: `GET /api/health`, `GET /api/cities`, `GET /api/cities/:citySlug/localities`, `GET /api/localities/resolve?lat&lng` (coordinates used for the lookup only, never stored), `GET /api/categories`. Bad input gets a 400 listing each problem.
- Local database without Docker: `npm run db:dev` (PGlite + PostGIS over the Postgres protocol, data in `.data/pglite`). Docker option: `docker compose up -d db`.
- Tests: 38 in total. API tests run against one embedded Postgres + PostGIS started per test run (`apps/api/src/test/global-setup.ts`), including an HTTP test of the real app configuration.
- CI: `.github/workflows/ci.yml` runs `nx run-many -t lint typecheck test build` on Node 26.

**Decisions:** ADR-0001 to ADR-0005 accepted. Drizzle over Prisma was an engineering call (ADR-0005). Plain Zod config instead of `@nestjs/config`. Vitest for every project.

**Verified:** `npm run verify` green. The built API served every endpoint against the local no-Docker database after `db:migrate` and `db:seed`.

**Leftovers and follow-ups**
- FND-03: the typed API client for the app comes in S02 (the shared DTOs already exist).
- FND-04: replace the stand-in seed with real locality polygons once the launch city is chosen (PRD §14, question 1).
- FND-06 (Sentry, structured logs, analytics) not started: proposed split is request logging in S03, Sentry and analytics in S11.
- Docker is not installed on the development machine. PGlite's PostGIS is experimental; install Docker Desktop before S05 (MinIO for uploads) and S08 (Redis), or point at managed services.
- npm 11 blocks package install scripts. Nothing needs them yet; if a package does, approve it with `npm install-scripts approve <package>`.
- Migrations run from source with `tsx`. Packaging them for production comes with deployment.
- `nx test api` takes about 15-20 s because PGlite loads PostGIS once per run.

**Notes for S02**
- `nx serve app` also starts `api:serve` (Nx `dependsOn`), so have the local database running first (`npm run db:dev`).
- The app and console proxy `/api` to `http://localhost:3000` (ports 4200 and 4300).
- Use `CityDto`, `LocalityDto` and `CategoryDto` from `@whereisit/shared-models` for the city and locality picker.
