# WhereIsIt

A community app that helps people who've moved to a new city find things and services by asking locals. Users post requests; other users suggest places, including small businesses that aren't online. Free for users; businesses pay for everything they publish (listing, responses to requests, promotions). Clients: web, Android and iOS.

## Status

Building release 1 in sessions: see `docs/pm/BUILD-SESSIONS.md` for the session plan, the protocol every session follows, and the log of what each session did. Accepted decisions: ADR-0001 to ADR-0006 and ADR-0009 (`docs/adr/`); the rest of the architecture doc section 1 is still Proposed.

## Read first

- Product requirements, stories and acceptance criteria: `docs/product/PRD.md`
- Architecture and stack decisions: `docs/architecture/ARCHITECTURE.md`
- UX: navigation, wireframes, trust UI, glossary: `docs/design/UX.md`
- Roadmap, backlog, risks: `docs/pm/ROADMAP.md`, `docs/pm/BACKLOG.md`, `docs/pm/RISKS.md`
- Accepted decisions: `docs/adr/` (create as decisions are accepted)

## Stack

Nx monorepo (classic layout). Ionic Angular + Capacitor for one client covering web, Android and iOS. Angular console app for the vendor portal and admin. NestJS API and worker. PostgreSQL + PostGIS with Drizzle ORM (PGlite + PostGIS for tests and no-Docker development). Redis + BullMQ. Our own auth in NestJS (Google, Apple, email code; a one-time WhatsApp phone check). No Firebase except FCM for Android push; APNs for iOS and Web Push for the web (ADR-0006 and ADR-0009, accepted). Amazon SES for email. Razorpay. MapLibre. S3-compatible storage. Spring Boot is the alternative if the team is stronger in Java (ADR-001).

## Commands

- `npm run verify`: lint, typecheck, test and build every project (same as CI). Run before finishing any work.
- `npm run db:dev` (local database without Docker), `npm run db:migrate`, `npm run db:seed`, `npm run db:generate` (after schema changes).
- `npm run start:api` / `start:app` / `start:console`.
- `npm run app:android` (build, sync, run on Android), `npm run app:sync` (both platforms; iOS sync needs macOS), `npx nx run app:cap-sync-android`.

## Code conventions

- Shared request/response types and Zod input schemas live in `libs/shared/models` (`@whereisit/shared-models`); the API validates with `ZodValidationPipe` and those schemas. Clients call the API through `@whereisit/api-client` (one class per API module, failures as `ApiError` with a `kind`).
- App: Ionic standalone components imported from their own entry points (`@ionic/angular/ion-button`, never the `@ionic/angular` barrel, which pulls every used component into the initial bundle). Every user-facing string lives in `apps/app/src/app/i18n/messages.ts`. Styles use the `--wi-*` tokens from `libs/ui/tokens`, never raw colours.
- Drizzle schema in `apps/api/src/db/schema/`; migrations in `apps/api/drizzle/` are generated, then reviewed. Ids are UUID v7. Locations use the `geoPoint` column type.
- Inject the database with `@Inject(DB)`; each API module owns its tables.
- Every API route needs a signed-in caller unless marked `@Public()` (global `AuthGuard`). Get the caller with `@CurrentUser()`, restrict with `@Roles(...)`, and throw auth failures with `authError(code)`. Limit abuse with `RateLimiter` (`apps/api/src/common/rate-limit.ts`).
- Database tests use the shared embedded Postgres from `apps/api/src/test/` (`connectTestDatabase()`); test files run one at a time.

## Product rules that code must respect

- Paid content never affects community ranking, confirmations or reputation, and is always labelled "Sponsored" or "Business" in text.
- Signing in needs Google, Apple or an email code. Suggesting, voting and confirming need a phone verified once (one account per phone). Nothing from an account without a verified phone counts toward ranking.
- Clients never receive exact user coordinates; they get the locality and a distance band. Strip EXIF from uploads.
- The credits ledger is only ever appended to. Every payment and webhook handler is safe to run twice. Treat the Razorpay webhook, not the client callback, as proof of payment.
- Vendor purchases happen on the web portal only; the mobile apps have no purchase flow.
- Use the UI vocabulary in `docs/design/UX.md` §6 (Request, Suggestion, Business response, Place, Confirmed).

## Skills in this repo (`.claude/skills/`)

- `product-planning`: PRDs, scope, user stories, metrics
- `project-management`: roadmap, sprints, estimates, risks, ADRs, issues. Keep `docs/pm/BACKLOG.md` status current when finishing work.
- `ui-ux-design`: flows, screen specs, accessibility and mobile checklists, trust UI
- `frontend-design` (Anthropic): visual identity and distinctive UI
- `doc-coauthoring` (Anthropic): co-writing specs and decision documents

## Environment notes

Development is on Windows: Node is installed, Java is not. iOS builds need macOS and Xcode (a Mac or a cloud macOS runner).
