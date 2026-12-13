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

### S02 App shell: 2026-12-13, done (Android checked on a real phone instead of an emulator)

**Built**
- Ionic 9 (standalone) and Capacitor 9 in `apps/app`. Five tabs (Home, Explore, Ask in the centre, Activity, Profile); every screen readable without an account, and no sign-in prompt anywhere yet.
- Area picker (AUTH-01): city, then locality, by "Use my location" (one coarse fix, reason shown before the prompt, coordinates rounded to about 100 m before they're sent, never stored) or from a searchable list. Refused location, location switched off, an uncovered area and no connection each get their own message, and the list is always the fallback. The choice is kept on the device (Capacitor Preferences). A guard sends people without an area to `/welcome?next=...` and continues to the page they were opening. The area shows in the Home and Explore headers and in Profile, and can be changed from any of them.
- Design tokens (FND-02): `libs/ui/tokens`, CSS custom properties (`--wi-*`) for spacing (4 px base), a 1.125 type scale, touch target, three radii and elevations, motion, and colour roles in light and dark, mapped onto Ionic's variables. Colour values are placeholders. A test compiles the SCSS and checks WCAG AA contrast for every text and boundary pair in both modes, so the real palette gets checked too.
- Base components: empty state, error state with retry (offline gets its own wording) and list skeleton. Explore lists the categories from the API with their synonyms.
- Typed API client (FND-03): `libs/shared/api-client` (`@whereisit/api-client`). One class per API module, 20 s timeout, failures as `ApiError` with a `kind` the screens act on.
- Strings: all user-facing text in `apps/app/src/app/i18n/messages.ts`, typed so a future Hindi catalogue can't miss a string (PRD §11).
- Capacitor (FND-05): `apps/app/android` and `apps/app/ios` committed. App id `com.whereisit.app`. Android declares coarse location only; iOS has the location reason text. Deep links: `whereisit://<path>` on both platforms, parsed into an in-app path only (tested against foreign hosts and schemes). Nx targets `cap-sync`, `cap-sync-android`, `cap-run-android`, `cap-open-android`, `cap-open-ios`; npm scripts `app:sync`, `app:android`.
- Tests: 68 in the app (store, guard, picker logic, picker page, deep links, device location, tabs, Explore), 14 in the API client, 41 token checks. The app was also driven in headless Chrome against the real API and the local database: 19 checks passed, including first run, "Use my location" with an emulated position, search, changing area, persistence across a reload, refused location, dark mode, the API being unreachable, and no console errors.

**Decisions**
- Typed client built on the shared DTOs, not generated from OpenAPI. Both ends import the same TypeScript types, so a contract change fails to compile on the other side without a generation step. Generate an OpenAPI document when a non-TypeScript consumer appears. ADR-014 is still Proposed and its text still says "generated"; record an ADR if the founder agrees.
- Ionic components are imported from their own entry points (`@ionic/angular/ion-button`). Through the barrel, esbuild put every component any lazy page used into the initial bundle.
- The Geolocation plugin is loaded only on Android and iOS. Its entry file always bundles a 250 kB location-button element; the web uses the browser's geolocation API directly. Initial bundle is now 532 kB raw, 142 kB gzipped (from 753 kB and 176 kB). The app's initial budget is 600 kB warning, 800 kB error: Angular plus the Ionic runtime is about 500 kB on its own.
- Strings in a typed TypeScript catalogue rather than Angular `$localize` or a library: no extra dependency, keys checked at compile time, and a runtime-loaded catalogue for R3 has the same shape.
- The API's port variable is now `API_PORT` (was `PORT`). Nx loads `.env` into every task, and Angular's dev server always takes `PORT`, so `npm run start:app` was starting on the API's port. Local `.env` files need the same rename.
- Sentence case for buttons (Material mode capitalised them); Ionic page transitions are switched off when the device asks for reduced motion.

**Android device check (after the commit)**
- Run on the founder's Samsung Galaxy S22 (Android 16, WebView 158) over wireless debugging, with a debug build and live reload through `adb reverse`, against the real API and the local database. Built with Gradle 9.8.2 and JDK 21 from the command line; no Android Studio or emulator needed. `npm run app:android -- --target <device>` builds, syncs and deploys.
- Checked: first run opens the picker with Pune's localities; picking Baner opens Home with "Baner, Pune"; all five tabs; Explore loads the categories; change area from Profile (Back button, tick on the current area, the phone's Back key returns); "Use my location" asks for approximate location only, and "Don't allow" shows the location-off message with the list as fallback; the area survives a cold restart; `whereisit://explore` opens Explore in the running app; no errors in the WebView console.
- Found and fixed in the README: on Windows `nx serve` listens on IPv6 `::1` only and adb connects over IPv4, so live reload needs `--host 127.0.0.1`.

**Not verified, and why**
- No emulator run: the real phone stood in for it.
- iOS: the project is generated, but `cap sync ios` fails on Windows (Capacitor links its Swift packages with symlinks). Run `npm run app:sync` on a Mac before opening Xcode; `Package.swift` is rewritten then.

**Leftovers and follow-ups**
- FND-05: build and run iOS on a Mac. A standalone Android build (no dev server) waits for a deployed API (see the API URL item below). Add https App Links (`autoVerify`, `assetlinks.json`) and iOS Universal Links (Associated Domains, `apple-app-site-association`) once the domain exists (PRD §14, question 3); add the host to `appSettings.deepLinks.webHosts`.
- The app id `com.whereisit.app` and the `whereisit` scheme are placeholders tied to the brand decision. Changing the app id after the first store upload means a new listing.
- Native release builds need an absolute API URL in `apps/app/src/app/app-settings.ts`, and the API's `CORS_ORIGINS` then needs `https://localhost` (Android) and `capacitor://localhost` (iOS). Development uses live reload through the dev server, which needs neither.
- When request logging arrives (FND-06), don't log the query string of `/api/localities/resolve`: it carries the rounded coordinates.
- The saved area is a snapshot of the locality. If localities are renamed or removed later (ADMIN-01), refresh or drop it on start.
- `android:allowBackup` is on (Capacitor's default). Review it with secure token storage in S04.
- This machine also runs a separate PostgreSQL on port 5432, so `npm run db:dev` fails there. Use `DEV_DB_PORT=5433` and port 5433 in `DATABASE_URL` (README).
- Not yet checked by hand: 200% zoom and large system fonts, TalkBack and VoiceOver. Due in the BETA-01 accessibility pass, if not earlier.

**Notes for S03**
- S03 is API-only. The client side of sign-in (S04) should add an `HttpInterceptor` for the access token and refresh; the API client classes go through `HttpClient`, so an interceptor covers them all. Add `unauthorized` to `ApiErrorKind` when 401s exist.
- New API endpoints: add their DTOs to `libs/shared/models` and a method to the matching class in `libs/shared/api-client`.
- Rate-limit responses (429) already map to `ApiError` kind `rate-limited`.
