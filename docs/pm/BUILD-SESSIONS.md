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

### S03 Auth API: 2026-12-13, done

**Built**
- Tables (migration `0002_users_and_auth`): `users` (verified email, unique; display name; roles array; status), `user_identities` (unique provider + subject), `auth_sessions` (one row per refresh token, grouped in families), `otp_challenges`. The users module owns `users`; the auth module owns the other three.
- Endpoints: `POST /api/auth/email/start` and `/email/verify` (AUTH-06), `/auth/google` and `/auth/apple` (AUTH-02, API side), `/auth/refresh`, `/auth/sign-out`, `/auth/sign-out-everywhere`, and `GET /api/me`.
- Email codes: 6 digits, 10 minutes, 5 tries, counted atomically. Only the newest code for an address works. The address and code are stored only as HMAC-SHA256 hashes. Same answer whether or not the address has an account. Limits per address are counted from the challenges table, so they survive restarts: 30 s between codes, 5 an hour, 10 a day. A code whose email failed to send is deleted, so it doesn't count. `EmailSender` has a console adapter (development: the code is printed in the API log) and an SES v2 adapter (production).
- Google and Apple: ID tokens are checked with `jose` against the providers' published keys: signature (RS256 only), issuer, audience (`GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS`) and expiry. For Apple, the token must carry the SHA-256 hex of the nonce the app sends. A failure to fetch the keys is our problem (5xx), not a bad token (401). With no client IDs set, the option answers 503 `provider_not_configured`.
- Account linking (AUTH-07): an identity already known signs into its account; otherwise a verified email joins the account with that email; otherwise a new account is created. Unverified emails never link. Runs in a transaction and retries once if two first sign-ins race.
- Sessions: 15-minute HS256 access token (`sub`, `roles`, issuer and audience checked); 60-day opaque refresh token, stored as SHA-256 and replaced on every use. Presenting a rotated token revokes its whole family (`token_reuse`, logged as a warning). Suspended accounts are refused at sign-in, and refresh revokes their family.
- Token delivery: `tokenTransport: 'cookie'` (default, web) sets an httpOnly, SameSite=Strict cookie `wi_refresh` scoped to `/api/auth` (Secure everywhere except `NODE_ENV=development`). `'body'` (Android and iOS) returns the token in the response. Refresh and sign-out answer the way the token arrived. A dead cookie is cleared.
- Global `AuthGuard`: every route needs a Bearer access token unless `@Public()`; `@Roles()` and `@CurrentUser()`. Health, geo and catalog are marked public.
- `RateLimiter` (in memory, fixed windows) with a 429 body `{ code: 'rate_limited', retryAfterSeconds }` plus a `Retry-After` header. Limits per network address, generous because of carrier NAT: 30 code emails an hour, 60 code checks and 60 Google or Apple sign-ins per 10 minutes. Refresh has no limit: its tokens can't be guessed.
- Configuration: `AUTH_TOKEN_SECRET`, `AUTH_HASH_SECRET`, `GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS`, `EMAIL_TRANSPORT`, `EMAIL_FROM`, `AWS_REGION`, `TRUST_PROXY`. Development has defaults. Production refuses the development secrets, identical secrets, the console email adapter and the default sender.
- Shared models: auth schemas and DTOs (`AuthSessionDto`, `MeDto`, `AuthErrorCode`), `ApiErrorDto`, `RateLimitedErrorDto`. API client: `AuthApi` and `UsersApi`; `ApiError` now carries the server's `code` and `body`, and has `unauthorized` (401) and `forbidden` (403) kinds.
- Tests: API 81 (was 38), shared-models 29, api-client 20. Database tests cover codes, limits, linking, rotation, reuse, the grace window, sign-out and suspension. An HTTP test runs the web cookie flow and the native Google flow end to end through the real app configuration, including reuse detection (the "done when" check). The key reuse test was checked against a deliberately broken build and failed as it should. Google and Apple tokens are signed with a local key pair, so no network is needed.

**Decisions** (inside ADR-0006, no new ADR)
- 30-second grace window on refresh reuse: a token rotated less than 30 s earlier gets `refresh_token_superseded` (retry with the newest token) and the session stays up. Without it, two browser tabs refreshing together would sign the person out. Same idea as Auth0's reuse interval.
- Refresh token in a cookie for the web and in the body for native, chosen per request by `tokenTransport`. The cookie is SameSite=Strict, so **the web app and the API must be on the same site** (for example `app.<domain>` and `api.<domain>`). Revisit if they end up on different sites.
- HS256 with one secret: only this API verifies access tokens. Changing the secret only forces a refresh. Switch to asymmetric keys if another service needs to verify tokens.
- Secure by default: the global guard locks any route that isn't marked `@Public()`.
- `jose` for JWTs and the provider keys (one small dependency, no Passport); `@aws-sdk/client-sesv2` for email. Cookies are parsed by hand (one cookie), no `cookie-parser`.
- Codes and addresses are hashed with HMAC keyed by `AUTH_HASH_SECRET`, with a prefix per kind (`email:`, `otp:`). Phone hashes in S04 should use `phone:`. That secret must never change once phones are stored.

**Verified:** `npm run verify` green. The built API was run against a fresh in-memory PGlite database (migrated and seeded): email code from the console log, sign-in with cookie, `/me` with and without a token, refresh by cookie, public reads still open, Google answering `provider_not_configured`, 429 with `Retry-After` on an early resend, sign-out clearing the cookie.

**Leftovers and follow-ups**
- External setup before real sign-ins (ADR-0006 "Must do"): Google OAuth client IDs (web, Android with SHA-1s, iOS); Apple bundle ID and web Services ID; SES production access, a verified sending domain with SPF, DKIM and DMARC, and an IAM role allowed `ses:SendEmail`; real `AUTH_*` secrets in a secrets manager.
- Rate limits per network address live in memory, which is correct for one instance only. Move them to Redis in S08.
- Expired `otp_challenges` and `auth_sessions` rows pile up. Add a cleanup job with the worker in S08.
- Sign-in emails are sent within the request. Move them to the queue in S08 if SES latency shows.
- Behind a load balancer, set `TRUST_PROXY`. Otherwise every caller shares the balancer's address and its rate limits.
- Access tokens can't be revoked early: suspension and "sign out everywhere" take up to 15 minutes to reach them. Moderation (S09) may want a status check on writes.
- FND-06 request logging is still not done (S01 had proposed S03). When it's added, never log the `Authorization` header, cookies, request bodies of `/auth/*` or the `/localities/resolve` query string.
- Not built here: listing your own sessions or devices (not in the stories).

**Notes for S04**
- Client flow: on the web, keep the access token in memory and call `AuthApi.refresh()` on start to restore the session from the cookie. On Android and iOS, pass `tokenTransport: 'body'` and keep the refresh token in the Keychain or Keystore. Review `android:allowBackup` then (S02 note).
- Interceptor: add `Authorization: Bearer`. On 401 `access_token_invalid`, refresh once (single flight, one refresh at a time) and retry. On `refresh_token_superseded`, retry the refresh once. On `refresh_token_invalid` or `account_suspended`, the person is signed out. Leave `/auth/*` calls alone.
- `isNewUser` marks a first sign-in: show terms acceptance (MOD-05) and profile setup there. Email-code accounts have no display name yet.
- Apple: give Apple the SHA-256 hex of a random nonce and send the raw nonce to the API. Check that the social-login plugin lets the app do this. Send `displayName` from Apple's first-sign-in response.
- The code screen can show `attemptsLeft` from the `code_wrong` error body (`ApiError.body`) and wait `resendAfterSeconds` before offering a resend.
- Phone check (AUTH-08): `otp_challenges` already has the `verify_phone` purpose and `whatsapp` channel. Add `user_id` to the challenge, and model the limits per phone on `EmailCodes.checkAddressLimits`. Add `phone_enc`, `phone_hash` (unique) and `phone_verified_at` to `users`.

### S04 Auth in the app, profile, phone check: 2026-12-13, done

**Built**
- Tables (migration `0003_profile_phone_terms`): `users` gains `home_city_id` and `home_locality_id`, `in_city_since` (first of the month), `born_here`, `phone_enc`, `phone_hash` (unique), `phone_verified_at`, `terms_version` and `terms_accepted_at`. `otp_challenges` gains `user_id`, so a phone code belongs to the account that asked for it.
- Endpoints: `PUT /api/me/profile` (AUTH-03), `POST /api/me/phone/start` and `/me/phone/verify` (AUTH-08). `GET /api/me` and every sign-in now return the home area, time in the city, the masked phone (`+91 ••••• •3210`) and the accepted terms version.
- Codes: the email-code logic became `CodeChallenges`, a core shared by email and phone codes with a policy each. Phone codes: 6 digits, 10 minutes, 5 tries, 45 s between codes, 3 an hour and 5 a day per number, 5 a day per account, plus 20 sends an hour and 60 checks per 10 minutes per network address.
- Phone check: Indian mobiles only (`+91`, typed with or without the prefix, spaces or a leading 0). One account per phone: a number already verified on another account is refused with `phone_taken` (409) at the verify step, logged as a warning. An account that already has a phone gets `phone_already_verified`. A code whose WhatsApp message failed is deleted and answers `whatsapp_not_sent` (503).
- WhatsApp: `WhatsAppSender` with a console adapter (development: the code is printed in the API log, with the number masked) and a Cloud API adapter (an authentication template with a copy-code button, 10 s timeout).
- Phone numbers at rest: AES-256-GCM (`FieldCipher`, versioned format `v1.iv.tag.ciphertext`, key `FIELD_ENCRYPTION_KEY`) plus an HMAC lookup hash with the `phone:` prefix. The plain number is never stored or logged.
- Terms (MOD-05): every sign-in request carries `termsVersion`, recorded in the same transaction as the sign-in. Terms and community guidelines pages (`/terms`, `/guidelines`), also opened from the sign-in screen. The text is a draft.
- App sign-in (AUTH-02 client, AUTH-06 screen): one sign-in sheet titled for the action that asked for it (post, suggest, vote, confirm). It offers Google and Apple through `@capgo/capacitor-social-login`, loaded only when tapped, and an email code. Code entry: one field with one-time-code autofill, paste of a whole message, auto-submit at 6 digits, tries left, a resend countdown. A first sign-in (or an account with no name) continues to a welcome step with the profile form.
- Sessions (AUTH-07): `Session` restores at start, refreshes 60 s before the access token expires (one refresh at a time, one retry on `refresh_token_superseded`), and ends on `refresh_token_invalid`, reuse or suspension. On the web the refresh token stays in the httpOnly cookie. On Android and iOS it is kept by `capacitor-secure-storage-plugin` (Keystore, Keychain); its web fallback is plain localStorage, so the web never uses it. Offline at start, the saved session is kept and retried when the connection returns. The interceptor adds the access token to API calls (not to `/auth/*`) and retries once after a 401 `access_token_invalid`.
- Deferred sign-in: `AuthGate.requireSignIn(reason)` and `requireVerifiedPhone(reason)` open the sign-in or phone sheet over the current screen and resolve to true once done, so the screen carries on with what the person started and nothing typed is lost.
- Profile tab: signed-out card with Sign in; signed in, the person (initial, name, "In Pune since June 2024" or "Born and raised in Pune", "Lives in Baner, Pune"), Edit profile, phone row (Verify phone, or Verified with the masked number), your area, guidelines and terms, Sign out and Sign out on all devices (with a confirmation). Edit profile (`/profile/edit`) and the welcome step share `ProfileForm`: name, home area (the area picker in a new "pick" mode; the browsing area is offered first), and time in the city (moved here with month and year, born and raised here, or prefer not to say).
- Android: `android:allowBackup="false"`, so a refresh token is never restored onto another phone. Sign-in providers limited to Google and Apple in `capacitor.config.ts`; Facebook and Twitter SDKs left out of the build through `android/gradle.properties`.
- Configuration: `FIELD_ENCRYPTION_KEY`, `WHATSAPP_TRANSPORT`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE`, `WHATSAPP_GRAPH_VERSION` (in `.env.example`). Production refuses the development key and the console WhatsApp adapter.
- Tests: API 110 (was 81), shared-models 62 (was 29), api-client 21 (was 20), app 162 (was 68). New app specs cover the session, interceptor, code entry, provider choice, sign-in sheet, phone sheet, gate, Profile page and profile form.

**Decisions** (inside ADR-0006, no new ADR)
- Terms are accepted by continuing at sign-in, as in the UX wireframe, with no separate checkbox. The version is recorded on every sign-in, so a changed version is picked up at the next sign-in.
- "Number already used" is only answered at the verify step, after the code proves the person holds the number. The start step answers the same for every number, so it can't be used to find out whether a number has an account. Limits per number count across accounts.
- `TERMS_VERSION` lives in the app (`i18n/messages.ts`), not in shared-models: importing any value from shared-models pulls Zod into the app bundle. The app imports only types from it.
- Home city is derived from the home locality. The column is `born_here` (the architecture doc said `is_native`; doc updated).
- Google is offered on iOS only together with Apple (App Store rule 4.8); Apple is offered on iOS and the web, never on Android. Both buttons stay hidden until their client IDs are set in `app-settings.ts`.
- `provideIonicAngular({ useSetInputAPI: true })`, so modal `componentProps` reach signal inputs.
- The profile photo waits for media uploads and EXIF stripping in S05.

**Verified:** `npm run verify` green. Initial bundle unchanged at 561 kB raw, 155 kB gzipped; the sign-in sheet is a 13 kB lazy chunk.
- The web app was driven in headless Chrome at phone size against the real API and the local database: 14 checks passed. Signed-out Profile, the sign-in sheet with the terms links, the terms page opened from sign-in, sending an email code, a wrong code with tries left, the right code leading a new person to the welcome step with the browsing area offered as home, saving the profile, Edit profile, the phone check by WhatsApp code to the verified row, a reload restoring the session from the cookie, sign out, and still signed out after a reload. No token in localStorage. The only console error was the 400 from the deliberately wrong code.
- Through the dev proxy with curl: sign-in refused without `termsVersion`, the cookie is httpOnly on `/api/auth`, both month and born-here refused, a bad number refused, the per-number wait applying across accounts, `phone_already_verified`, `phone_taken` for a second account, sign-out clearing the cookie and a later refresh answering `refresh_token_invalid`. In the database the phone exists only as `v1.…` ciphertext and a hash.
- Android: `cap sync` picks up both new plugins; the debug build compiles, with no Facebook library on its classpath (APK 17.9 MB).
- On the founder's Galaxy S22 (Android 16, wireless adb, live reload against the local API), every step passed:
  - Profile signed out opens the sign-in sheet; the email field brings up the email keyboard and its Go key sends the code.
  - The code step shows the resend countdown and opens the number pad by itself; the right code signs in, and the welcome step offers the browsing area as home.
  - Force-stopping and restarting the app keeps the person signed in (the refresh token comes back from the Keystore). Reloading on `/profile/edit` restores the session before the guard runs.
  - Edit profile: picking a home area, month and year popovers, saving; Profile then reads "In Pune since March 2023" and "Lives in Kharadi, Pune".
  - Phone check: phone keypad with the `+91` prefix, code from the API log, then "Verified" with the masked number.
  - Sign out shows its toast. The back button closes only the sign-in sheet, not the app, and the person is still signed out after a restart. Signing in again as a returning person skips the welcome step.
- Fixed after the phone check:
  - Choosing a month or year reset "time in the city" to nothing: Ionic's `ionChange` bubbles, so the selects inside the radio group fired the group's handler. `ProfileForm` now ignores change events from inside the group; its spec dispatches bubbling events, as Ionic does, and failed before the fix.
  - The code field did not focus on Android, so the number pad did not open. `CodeEntry` now waits for Ionic's input to be ready (`componentOnReady`) before focusing it.
  - The "Profile saved." and "You are signed out." toasts covered the tab bar. They are now anchored above it (`positionAnchor`); measured in headless Chrome, they end 8 px above the tabs.

**Leftovers and follow-ups**
- The welcome step can be closed (back button or swipe). The person stays signed in without a name, and Profile shows "Add your name". S05 should ask for a name before the first request is posted if it is still missing.
- Google and Apple: OAuth client IDs (web; Android with the debug and release SHA-1s; iOS) and the Apple Services ID with its redirect URL, in `app-settings.ts` and the API's `GOOGLE_CLIENT_IDS` and `APPLE_CLIENT_IDS`. Then check both end to end. The Google button uses a plain icon; Google's branding rules want the official "G" mark before launch.
- WhatsApp: a Meta Business account, a WhatsApp Business number and an approved authentication template with a copy-code button. Confirm the button parameters of the Cloud API adapter with a test send. Keep the access token in a secrets manager.
- iOS (needs a Mac): `cap sync ios`, the Sign in with Apple capability, the Google URL scheme, and leaving the Facebook SDK out of the iOS build (the equivalent of the Android properties).
- The Capacitor CLI doesn't run plugin hooks in an Nx workspace: it reads hook scripts from the root `package.json`. That is why the provider exclusions sit in `android/gradle.properties`; keep them in step with `capacitor.config.ts`.
- Legal: the terms and guidelines are drafts for the founder and a lawyer; a privacy policy is needed for the stores (S11). `supportEmail` in `app-settings.ts` is a placeholder (`support@whereisit.invalid`), and there is no support process yet for "this number is mine".
- People already signed in are not asked again when the terms version changes; they accept it at their next sign-in. Decide before launch whether a change should prompt everyone.
- Phone encryption uses a key from the environment. Move to envelope encryption with a KMS when secrets move to a secrets manager.
- Ionic's `ion-input` adds its own empty `role="alert"` element when it has helper text, next to ours. Review in the accessibility pass (BETA-01), possibly by using Ionic's `errorText`.
- `nx serve app` also starts the API (`dependsOn: api:serve`); don't run `npm run start:api` alongside it.
- Running on a phone with live reload makes the Capacitor CLI add `android:networkSecurityConfig` to `AndroidManifest.xml` and write `res/xml/network_security_config.xml`, which allows plain http for the whole app. Revert both before committing; they must never reach a release build.

**Notes for S05**
- Posting a request: call `await gate.requireSignIn('post')` from the Ask screen before sending, and carry on if it returns true. Posting needs no phone (PRD v0.2); suggestions, votes and confirmations (S07) use `requireVerifiedPhone`.
- `Session.user().homeArea` is a sensible default locality for a new request, after the browsing area.
- Add the profile photo with media uploads: strip EXIF, show it in the Profile header in place of the initial.
- Request routes are signed-in by default (global guard); use `@CurrentUser()`.

### S05 Requests and media: 2026-12-13, done

**Built**
- Tables (migration `0004_requests_and_media`): `media` (owner, purpose `request_photo` or `avatar`, status pending, ready, rejected or deleted, declared type and size, object key, width, height, size, `attached_at`); `requests` (author, `client_ref`, city, locality, `location` as the locality's centre, title, body, category, urgency, `budget_inr`, `photo_id`, status, `flags`); `users.photo_media_id`.
- Media (ADR-012): `POST /api/media/uploads` answers a presigned PUT URL valid for 10 minutes (30 uploads an hour per account); the app sends the file straight to storage; `POST /api/media/:id/complete` checks the real format from the bytes (JPEG, PNG or WebP, at most 10 MB and 50 megapixels), turns it the right way up, resizes it (request photos to 1600 px on the longest side, avatars cropped to 512 × 512 around the interesting part) and re-encodes it as WebP with no metadata at `m/{id}.webp`. The raw upload is deleted. An image is attached once, to one request or one profile, and only by its owner.
- Storage behind `ObjectStorage`: `S3Storage` for any S3-compatible bucket (signs content type and length, so a URL can't carry a bigger file) and `LocalDiskStorage` for development (`.data/media`, HMAC-signed upload URLs, served by `/api/media/local`). Production refuses local storage. Settings: `MEDIA_STORAGE`, `MEDIA_LOCAL_DIR`, `MEDIA_PUBLIC_BASE_URL`, `S3_BUCKET`, `S3_ENDPOINT`, `S3_FORCE_PATH_STYLE` (in `.env.example`).
- Requests (ASK-01, ASK-04): `POST /api/requests` (201; 200 with the first request when the same `clientRef` is sent again), `GET /api/requests?localityId=&cursor=&limit=` (newest first, keyset paging on the UUID v7 id) and `GET /api/requests/:id`, both readable without an account. Posting needs a name (`name_required`). Title 10-140 characters with spaces collapsed, details up to 2000, budget in whole rupees up to 1 crore. 5 requests an hour per account, counted in the database under an advisory lock, answering 429 with `Retry-After`.
- Content checks (`moderation/`): profanity in English, Hinglish and Devanagari, with lookalike letters and stretched words caught, is refused with 400 `content_not_allowed` naming the field. Phone numbers, links and email addresses are posted but recorded in `requests.flags` for the moderation queue.
- Category suggestion from synonyms (`suggestCategories` in shared-models, Zod-free so the app can import it through `@whereisit/shared-models/category-suggest`). The app shows the suggestion as the person types; when the app sends no category, the API suggests one from the same code.
- Profile photo (finishes AUTH-03): `PUT /api/me/photo` and `DELETE /api/me/photo`; `photoUrl` on `MeDto` and on the author of a request (`PersonDto`: name, photo, home city and time in the city, never the locality or contact details).
- Ask screen: what you need (with a counter), details, category (suggested, changeable, or "Not sure"), where (the browsing area, changeable through the area picker's new "request" wording), when (today, this week, any time), photo and budget. Anyone can fill it in; Post asks for sign-in and, if missing, a name (`AuthGate.requireName`, `NameStepModal`). The draft stays on the device until posted. Offline, the post waits and is sent with the same `clientRef` when the connection returns. A photo picked while signed out is held on the device and uploaded at Post; signed in, it uploads at once, with retry and remove.
- Photos in the app: `PhotoUploader` redraws the photo on the device (upright, at most 1600 px, JPEG) before sending, so it is quicker on a weak signal; the server strips metadata whatever arrives. `photoErrorMessage` gives the same wording on Ask and Profile.
- Request page (`/requests/:id`, outside the tabs so a link opens from anywhere): title, area and time, who asked with their photo and time in the city, urgency, category, budget, details, photo, "This is your request" for the asker, and an empty "Suggestions from locals (0)" section until S07. Not found and offline states.
- Home lists the requests in the browsing area, newest first, with pull to refresh, paging at the end of the list, a reload when coming back to the tab, and the existing empty state. The ranked feed is FEED-01 in S07.
- Edit profile: photo add, change and remove (`ProfilePhoto`); the Profile header and requests show it through a shared `Avatar`.
- The tab bar hides while the on-screen keyboard is open (`KeyboardState`), so forms keep the screen.
- Tests: API 196 (was 110), shared-models 97 (was 62), api-client 26 (was 21), app 207 (was 162).

**Decisions** (inside ADR-0004 and the proposed ADR-012, no new ADR)
- Images are processed by the API when the upload completes, until the worker exists (S08). sharp 0.35 has no install script and runs on Windows.
- Development stores media on local disk with URLs signed like S3's, instead of MinIO: Docker isn't installed here, and the app's upload code is the same either way.
- A request's location is its locality's centre. Nobody is asked for an exact point, and none is ever returned.
- Budget is one amount in rupees (`budget_inr`), not a range: simpler to type and to show ("Budget about ₹1,500").
- The rate limit is counted in the database, not the in-memory `RateLimiter`, so it holds across API instances and restarts.
- Every image is re-encoded, so there is no `exif_stripped` flag: a ready image has no metadata by construction.
- Locality defaults to the area being browsed. The PRD's "defaults to mine" reads that way here; the home area is one tap away in the picker.

**Verified:** `npm run verify` green. Initial bundle 565 kB raw, 156 kB gzipped (was 561 and 155); the Ask screen is a 107 kB lazy chunk (19 kB gzipped).
- Done-when, in headless Chrome at phone size against the real API and the local database: first run in Baner, Ask filled in while signed out with a 2400 × 1800 JPEG carrying GPS and an orientation tag, the category suggested ("Tailoring and alterations"), the photo held, Post, sign-in by email code, the welcome step for the name, then the request page with the photo, and the request on Home 1.5 s after posting, above an older one. The served photo was a 1200 × 1600 WebP, turned upright, with no EXIF, XMP or ICC data; the raw upload was gone from storage; the API's answer held no coordinates. No console errors.
- Profile photo in the same way: saved, shown on Edit profile and in the Profile header, served as a 512 × 512 WebP with no EXIF.
- Found and fixed by that check: the dev server answered 404 for every image, because Express's `sendFile` refuses paths through a dot folder (`.data/media`). Images are now sent from memory, and the test storage lives under a `.data` folder so the HTTP spec catches it.
- On the founder's Galaxy S22 (Android 16, wireless adb, live reload against the local API), every step passed after the fixes below:
  - Signed out: typing a title suggested "Home repairs"; a reload of the app brought the draft back; the budget opened the number pad; "Add photo" opened Android's photo picker, and the photo came back upright and was held until Post.
  - Post asked for sign-in ("Sign in to post your request"), the code went in by itself, and closing the welcome step without a name led to "Add your name" before posting. The request page then showed the name, urgency, category, "Budget about ₹800", the details and the photo; Home listed the request with its thumbnail; the back gesture returned to Home.
  - Edit profile: a photo picked, saved and shown at once, then in the Profile header and next to the author of a second request. Signed in, that second request posted without any sheet.
- Fixed after the phone check:
  - With the keyboard open, the tab bar and the Post footer both stayed above it, leaving a quarter of the screen for the form. Ionic hides the tab bar only on events from the Capacitor keyboard plugin, which isn't installed. `KeyboardState` (Android and iOS only) now notices the keyboard from the viewport's height, and the tabs page hides the tab bar while it is open. Post stays above the keyboard.
  - The photo thumbnail overlapped the budget field's label: more space below both.
  - "Add budget" now puts the cursor in the new field, with the number pad open.
  - After posting, Ask scrolls back to the top for the next request.
- Android's photo picker offers no camera, so a photo can't be taken from Ask yet.

**Leftovers and follow-ups**
- Taking a photo from Ask: Android's photo picker has no camera. Add a "Take photo" choice with `@capacitor/camera` (a new dependency, for the founder to approve).
- Consider `@capacitor/keyboard` (a new dependency): Ionic's own keyboard handling (tab bar, scroll assist) expects it; `KeyboardState` stands in for the tab bar until then.
- Not checked on the phone: posting offline and sending when the connection returns (turning the network off drops wireless adb). The browser spec covers it; check by hand on the phone with mobile data off.
- HEIC photos (iPhone, some Android phones) are refused unless the device can redraw them as JPEG first. Decide whether the API should accept HEIC (sharp needs a build with libheif).
- S3 or R2 is unit-tested only. Before staging: a bucket with CORS allowing PUT from the app's origins, public read on `m/*` only, a lifecycle rule expiring `uploads/*`, and one upload end to end.
- S08: move image processing to the worker, and delete media left pending or never attached (a replaced or removed profile photo is already deleted from storage).
- S09: the moderation queue showing `requests.flags` (MOD-02), and report and block on the request page (MOD-01). A removed request should delete its photo.
- The request page has no share or "..." menu yet (ASK-05, MOD-01) and no edit or close (ASK-03, S10). "We've notified people nearby" waits for S08.
- Home has no offline copy of the list (UX §5 wants cached items with an offline bar): part of the feed in S07.
- Ask doesn't show "Already answered nearby" (ASK-02, S11) or the business switch (ASK-06, R2).
- ADR-012 (media) is still Proposed in the architecture doc although the build now follows it; accept it, or say what to change.
- `profile-form.ts` has an older lint warning (unused `_`).

**Notes for S06**
- Place photos can reuse the media pipeline: add a purpose to `MEDIA_PURPOSES` and the `media_purpose` enum (a migration), with its size rule in `image-processing.ts`; `MediaService.attach()` keeps each image on one owner.
- In the app, reuse `PhotoUploader`, `photoErrorMessage` and `Avatar`.
- Places need real pins, unlike requests: a place's position is public, a person's never is. Use the `geoPoint` column type.
- Links to a request are `/requests/:id`, open without an account and outside the tabs; the suggestions section on that page is where S07 adds suggestions.

### S06 Places and map: 2026-12-14, done

**Built**
- Table `places` (migration `0005_places`): creator, `client_ref`, city, locality, `location` (`geoPoint`, with a gist index on `location::geography` for distances), name, category, `address_text`, `phone_enc`, `hours` (opens, closes, closed days), `photo_id`, status (active, closed, merged, removed), `merged_into_id`, `confirmations_count`, `last_confirmed_at`, `checked_at`, `flags`. Media purposes gain `place_photo`.
- API (`places/`):
  - `POST /api/places` needs a verified phone: the new `@VerifiedPhone()` decorator answers 403 `phone_required`. Sending the same `clientRef` again answers 200 with the first place.
  - Name 2-80 characters. Address up to 200. Phone is an Indian mobile or landline with its area code, stored as `+91…` and encrypted with `FieldCipher`. Hours have opens, closes and closed days. The category must be active.
  - The pin must be in a launched locality or within 1 km of one (400 `outside_area`). The photo is attached through `MediaService`.
  - Profanity in the name or address is refused. Phone numbers and links are recorded in `flags`.
  - 10 places an hour and 30 a day per account, counted in the database.
  - `GET /api/places?localityId=` (active places, newest first, keyset paging), `GET /api/places/:id` (removed answers 404; merged names `mergedIntoId`) and `GET /api/places/similar?name=&lat=&lng=` are public. `similar` is limited to 60 a minute per IP. The creator is never returned.
- Duplicates (PLACE-03): candidates are active or closed places within 100 m (`ST_DWithin` on geography). Names are compared in TypeScript (`places/place-names.ts`):
  - Trigram similarity like pg_trgm, after folding common spellings: Lakshmi and Laxmi, Shree and Sri, double letters, a plural s.
  - Generic words (Tailors, Medical, Kirana, Hotel, Shop…) are ignored when both names have a distinctive word, so "Shree Ganesh Kirana" matches "Ganesh General Stores" but not "Shree Balaji Kirana".
  - One name containing the other's distinctive words also counts.
  - At most 3 candidates, best first, with distances rounded to 5 m.
  - `POST` answers 409 `possible_duplicate` with the candidates unless `notDuplicateOf` names them.
- Geo: `GET /api/geo/search?q=&citySlug=` through a `Geocoder` port. `LocalityGeocoder` stands in until the provider is chosen (ADR-008) and answers with locality names. `GeoService.findAreaForPin`.
- Map in the app (`map/`):
  - `PinMap` on MapLibre GL 6 (new dependency `maplibre-gl`). The library is a lazy chunk (1.13 MB, 257 kB gzipped) loaded only by the two screens that show a map. Its worker and CSS are copied as assets.
  - Pick mode has a fixed centre pin. Moving the map or tapping a spot sets it. It has zoom buttons and no rotation or tilt.
  - Show mode is still, described for screen readers, and created only when scrolled into view.
  - Offline or without WebGL it says "The map couldn't load."
  - The development style is OpenFreeMap's (`app-settings.ts`, no key).
- Add a place (`/places/new`, from Explore):
  - Name. The category is suggested from the name.
  - "Where is it?": the map, "Use my location" (precise if allowed; worse than 100 m shows a note to adjust) and "Search for an area".
  - Optional address or directions, phone, hours with closed days, and photo.
  - 600 ms after the name and pin settle, "Is it one of these?" lists similar places nearby: "Yes, it's this one" opens it, "No, it's a different place" carries on. A 409 from the API shows the same panel.
  - Add asks for sign-in ("Sign in to add a place") and the phone check only when needed.
  - A pick mode for other screens closes with the place.
- Android asks for `ACCESS_FINE_LOCATION` too (people can still choose approximate). The iOS purpose string covers pinning a place. `DeviceLocation.locatePrecise()`.
- Place page (`/places/:id`, outside the tabs, no account needed):
  - Header: "Reported closed" banner when closed, name, category and area, confirmation count.
  - Call (`tel:`). Directions open the Android maps chooser (`geo:`), Apple Maps or Google Maps.
  - Photo, then "What locals say" (empty until S07), details (address, phone, hours), map, and "Added by the community · last checked …".
  - A merged place opens the place it joined.
- Explore lists the places in the area, newest first, with "Show more places", an empty state inviting "Add a place", retry, and a reload when coming back.
- `PhotoDraft` and `PhotoField`: Ask's photo behaviour (held until sign-in, upload, retry, remove) for any media purpose.
- Tests: API 238 (was 196), shared-models 125 (was 97), api-client 30 (was 26), app 251 (was 207).

**Decisions** (inside ADR-0004 and the proposed ADR-008, no new ADR)
- Adding a place needs a verified phone, like suggesting: places feed ranking and confirmations, and one account per phone keeps that honest.
- Names are matched in TypeScript, not with pg_trgm. There are only a few candidates within 100 m, and Hinglish spellings and generic shop words need rules trigrams alone can't express.
- The similar-places check is public so it works before sign-in; the API checks again at create.
- Search finds an area, not the place. It moves the map, and the person still moves or taps it onto the place. Only when the map can't load does the area's middle become the pin, with a note to add the address.
- Tapping the map places the pin, so a pin can be set without dragging (WCAG 2.5.7). Double-tap zoom is off in pick mode; the buttons and pinch zoom.
- A pin up to 1 km outside every locality polygon still belongs to the nearest one, because development polygons are rough. Farther away it is refused.
- Place phones are encrypted, not hashed. Catching a duplicate by phone number needs a hash column later.
- Closed places are still offered as duplicates, so a reopened shop isn't added twice.
- Explore lists active places only, newest first; ranking and category pages are FEED-04.

**Verified:** `npm run verify` green. Initial bundle 576 kB raw, 160 kB gzipped (was 565 and 156): the new messages, four icons and `PlacesApi`. The map is lazy, as above.
- API end to end against the local database:
  - Adding a place: 401 without an account, 403 `phone_required` before the phone check, then 201 with phone and hours returned.
  - "Laxmi Tailors" 55 m away answered 409 with the first place. `similar` found it without an account.
  - Geo search for "Baner Road" answered Baner.
- In headless Chrome at phone size:
  - Explore listed the place.
  - The place page showed its details, "10:00 am to 8:30 pm, Closed on Sunday", and the map with tiles.
  - On Add a place, typing "Laxmi Tailors …" and "Use my location" (an emulated point, not a real one) offered the existing place 80 m away.
  - A second run: name "Ganesh Tailors" (Tailoring suggested), search "Baner Road", drag the map, phone, Add. Then sign-in by email code, the welcome step, the phone check, and the new place page with "Place added". No console errors.
  - A single tap on the map placed the pin.
- Found and fixed by the new specs: reading a failed resource's value throws, so a failed load broke the place page and Add a place's categories. Both now show the error state with retry.
- On the Galaxy S22 (Android 16, live reload):
  - Worked:
    - MapLibre in the WebView: tiles, drag, pinch and tap to place.
    - The category was suggested from "Anand Tailors".
    - The location prompt answered "Don't allow" showed the "Location is off" message.
    - Search for "Aundh", the phone keypad for Phone, and the native time pickers.
    - Add asked for the phone check, then added the place and opened it.
    - Call opened the dialer with the number (no call was placed). Directions opened Android's app chooser.
    - Explore listed the new place.
    - "Anand Tailor" at the same spot was offered as a duplicate, and "Yes, it's this one" opened it.
  - Found and fixed:
    - The "Location is off" message appeared below the screen. It now scrolls into view, and moving or tapping the map clears it.
    - "Use my location" read as finding the person, not the place: the help now says it works when you're at the place.
    - Opening search didn't focus the field. It now does, and the keyboard closes when results arrive so it doesn't cover them.
    - After choosing an area the map was off screen. It now scrolls back into view.
    - With the keyboard open, the footer's note took a third of the screen. It now hides while typing.
    - "0 m away" now reads "right by the pin" under 10 m.
    - The place page map was at street zoom 17. It is now 16, about 750 m across.
    - The phone check's intro now says adding places needs it.
  - Live reload adds `android:networkSecurityConfig` and `res/xml/network_security_config.xml`. Both were reverted.

**Leftovers and follow-ups**
- On iOS: check MapLibre's module worker in WKWebView (needs iOS 15 or later).
- Place page map: the compact attribution starts open and covers the bottom of the map. It closes only when the map is moved, and that map is still. Settle it with ADR-008, since attribution must stay visible.
- "Shree Sai Medical" suggests no category: Pharmacy's synonyms have "medical store" but not "medical" or "medicals", a common chemist name in India. Add them, and check that "… Medical Clinic" still suggests doctors.
- Back from Add a place (and from Ask) drops what was typed without asking.
- ADR-008: choose the tile and geocoding provider. Then write a `Geocoder` adapter (search by street and landmark, not only locality), use production tiles (OpenFreeMap is for development), and add a dark map style to match the dark theme.
- When a Content-Security-Policy is added: MapLibre needs `worker-src 'self'`, and the tile host in `connect-src` and `img-src`.
- Duplicates:
  - By phone number (needs a hash of the phone).
  - Devanagari and Latin spellings of the same name (transliteration).
  - Merging places already added twice needs the admin console (S09 or later).
- Place page still lacks report (MOD-01, S09), share (ASK-05, S11), suggest an edit (PLACE-04) and claim (R2). Requests it solved arrive with outcomes (S08).
- Add a place keeps no draft on the device and doesn't wait for the connection like Ask does.
- Move Ask onto `PhotoDraft` and `PhotoField`.
- Ask has the same failed-resource bug for categories (`categories.value()` in `ask-page.ts` and its template): give it the same fix.
- Explore's "Add a place" sits in the header, out of thumb reach (it is also in the empty state). Revisit with FEED-04.
- Messages are all in the initial bundle (+7 kB this session). Split them by screen before the initial bundle nears its 600 kB warning.
- A place photo was not added in the browser check: unit and API tests cover it.
- `profile-form.ts` still has its older lint warning.

**Notes for S07**
- Suggesting a place can open `AddPlacePage` as a modal with `mode: 'pick'` and `start` (a point). It closes with role `picked`: a `PlaceDto` when a new place was added, a `PlaceSummaryDto` when the person chose an existing one.
- Put `@VerifiedPhone()` on suggest and vote routes. In the app, use `AuthGate.requireVerifiedPhone('suggest')`.
- Picking an existing place by name in the area needs a new endpoint. `/places/similar` only looks within 100 m of a pin.
- The place page's "What locals say" section is where quotes from suggestions go. `confirmationsCount` and `lastConfirmedAt` are ready for S08.

### S07 Suggestions and trust: 2026-12-14, done

**Built**
- Tables `suggestions` and `suggestion_votes` (migration `0006_suggestions`), and `requests.suggestions_count`.
  - A suggestion has the request, author, `client_ref`, body, an optional place, `knowledge_source`, `affiliation`, `score`, `helpful_count` and a status (visible, removed).
  - One visible suggestion per place per request (a partial unique index).
  - A vote stores its weight. The requests location index is now on `location::geography`, for radius queries.
- Ranking (`ranking/scores.ts`): `voteWeight()` and `suggestionScore()` as in PRD §9. A vote weighs 0 from an account under 7 days old, without a verified phone, or linked to the place; otherwise min(1 + log10(1 + local reputation), 3). Each vote recounts the suggestion's score. Ties go to the newer suggestion.
- Distance bands (`geo/distance.ts`): same area, under 2 km, 2 to 5 km, 5 to 10 km, farther. They are measured between the suggester's home locality and the request's locality, never from a person's location. Without a home area there is no band.
- API (`suggestions/`):
  - `POST /api/requests/:id/suggestions` needs a verified phone. Sending the same `clientRef` again answers 200 with the first suggestion.
  - Body 10 to 1000 characters. Advice without a place is allowed. "How do you know" is required, and so is the connection answer.
  - Refused:
    - Profanity: `content_not_allowed`.
    - Phone numbers, links and emails in the text: `contact_details_not_allowed`. They belong on the place.
    - A closed or missing place: `place_unavailable`.
    - Your own request: 403 `own_request`.
    - A request no longer open or answered: 409 `request_closed`.
    - A place already suggested on the request: 409 `already_suggested`, with `suggestionId`.
    - More than 3 per person per request: 409 `too_many_on_request`.
    - More than 20 an hour per account: 429. Both limits are counted in the database under an advisory lock.
  - The first suggestion moves the request from open to answered.
  - `GET /api/requests/:id/suggestions` is public and ranked, at most 100. Each suggestion has its place (with phone and distance from the request area), the author, the trust line (band and confirmed suggestions), `helpfulCount`, and `helpfulByViewer` when a token is sent.
  - `PUT` and `DELETE /api/suggestions/:id/vote` need a verified phone. Not on your own suggestion (403 `own_suggestion`). Limited to 120 per 10 minutes per account.
  - `GET /api/places/:id/suggestions`: what locals said about a place, newest 20.
- `GET /api/places/search?lat=&lng=&q=|categoryId=` (public, 120 a minute per IP): active places within 10 km. By name it tolerates typos word by word, with prefixes and folded spellings ("Kothary footware" finds Kothari Footwear). By category it lists the nearest first.
- `GET /api/feed?localityId=&radiusKm=&categoryIds=&cursor=` (public): open and answered requests within 5 km of the area's centre (at most 25). Unanswered ones come first, then the newest, with keyset paging. A request drops out after 2, 8 or 30 days, by urgency. A category filter keeps requests without a category. The distance is rounded to 100 m.
- Auth: a valid token on a `@Public()` route now identifies the caller (`@Viewer()`). A bad token there is ignored.
- App:
  - Request page:
    - Suggestions ranked, each with the connection label first, the place (linked) with its area and distance, what they said, and the trust line: "Arjun Kale lives 2 to 5 km away, 9 years in Pune, goes there regularly". Then the place's confirmations, Helpful (n), Call and Directions.
    - Helpful asks for sign-in and the phone check when needed, then counts at once and is put back with a message if the API refuses. Your own suggestion shows "Your suggestion · n people found this helpful".
    - Empty, error and loading states. "Suggest a place" stays at the bottom for everyone but the asker while the request is open. The list reloads when coming back.
  - Suggest (`/requests/:id/suggest`):
    - "For: …", then places of the request's category nearby, or search by name. Places already suggested are marked; choosing one points to it ("See the suggestions").
    - "Add a place that isn't listed" opens Add a place in pick mode. "Not about one place?" leads to advice.
    - Why, or your advice. How do you know (worded for a place or for advice). Are you connected (only with a place, with a note that saying so is fine).
    - The draft is kept per request on the device and posted when back online.
    - Post asks for sign-in, the phone check and a name only then. The API's refusals show next to the field.
  - Home ("Can you help?"):
    - The feed with distance for other areas ("Aundh · 2.2 km"), the suggestion count ("No suggestions yet" stands out), and "Your request".
    - A "Categories you know" filter, kept on the device.
    - Empty states offer "Show all categories", "Show requests farther away" (15 km) and "Change area".
  - Place page: "What locals say" quotes each suggestion of the place with the connection label and who said it, linking to the request.
  - `Session.accessToken()` waits for a session restore in progress (found in the browser check, below).
- Tests: API 295 (was 238), shared-models 142 (was 125), api-client 35 (was 30), app 286 (was 251). A mutation check: counting votes instead of summing their weights fails the ranking test.

**Decisions** (inside the architecture doc and PRD §9, no new ADR)
- The tables are named `suggestions` and `suggestion_votes`, after the glossary, not `answers` and `votes`. The architecture doc is updated, including `suggestion_id` in outcomes and confirmations.
- One suggestion per place per request. A second person is pointed to the first to mark it helpful, so votes gather on one card.
- Contact details in a suggestion are refused, not flagged as on requests: a business's contact belongs on its place, and reaching people is what businesses pay for.
- The helpful count shows every vote; ranking uses the weights. A vote from a 3-day-old account shows in the count but doesn't move the suggestion.
- A vote's weight is fixed when it is cast. Local reputation counts as 0 and "linked to the place" as false until REP-01 (S08) and business links (R2).
- `confirmedSuggestions` in the trust line is 0 until outcomes exist (S08). The app shows it only above 0.
- The feed starts from the browsing area's centre, not the person's location: no location is needed, and it matches the "distance band" rule.
- "Categories you know" lives on the device until helper preferences (S08).
- The asker can mark other people's suggestions helpful. Accepting one is ANS-05 (S08).

**Verified:** `npm run verify` green. Initial bundle 581.9 kB raw, 161 kB gzipped (was 576 and 160). The Suggest screen and the category filter are lazy chunks.
- API end to end against the local database:
  - Five people were signed in by email code and verified by WhatsApp code from the log. They were made 30 days old, so their votes weigh.
  - Asha posted a request in Baner. Arjun (Aundh) suggested one tailor. Ravi (Baner) suggested another and said family runs it. Kiran (Kothrud) gave advice.
  - With two votes, one vote and none, the order was Arjun, Ravi, Kiran, though Kiran's was newest. The bands were under 5 km, same area and 5 to 10 km.
  - The feed listed unanswered requests first and this one with 3 suggestions. The place quoted Arjun. No home locality id was in any answer.
- In headless Chrome at phone size, 29 checks passed:
  - As a visitor: the ranked cards with trust lines, the "Family or friend runs it" label, advice without a place, the counts, "Suggest a place", and Helpful asking for sign-in.
  - Signed in as Meera: her earlier mark shown as pressed. Marking Ravi's counted at once. After a reload, the tie went to the newer suggestion.
  - Suggest: the category nearby with places already suggested marked; choosing one pointed to it; search by name; the missing answers named; a phone number refused next to the text; posted, back on the request with "Thanks! Your suggestion is posted." and "Your suggestion".
  - Home: unanswered requests first, "Aundh · 2.2 km", 4 suggestions; the filter narrowed it to Home repairs.
  - The place page quoted Arjun.
  - No console errors except the deliberate 400.
- Found and fixed in the browser check: at start, calls went out before the saved session was back. Signed-in-only calls retry after a 401, but the public suggestion list answered as if for a visitor, so your own Helpful marks didn't show after a reload. `Session.accessToken()` now waits for the restore. A test covers it.
- Found and fixed by the new specs:
  - Home's "load more" sent the whole feed object as its query.
  - Screen readers read the place link as "Lakshmi TailorsBaner". It now has a hidden comma.
- Checked against the ui-ux-design checklists. The gaps are under leftovers.
- Not done this session: a check on the Android phone.

**Leftovers and follow-ups**
- For the founder: should suggestions from an owner or staff rank lower, or only carry the label as now? PRD §9 doesn't say.
- Report and block on suggestions (MOD-01, S09). Removing a suggestion must lower `suggestions_count`, and move the request back to open when none are left.
- The penalty and review for an undisclosed connection needs business links (R2) and the moderation queue (S09).
- Editing or deleting your own suggestion isn't built. No story covers it yet.
- Place search shows no "searching" sign while it waits (cosmetic).
- The place page shows the newest 20 quotes, with no "more".
- The initial bundle is 18 kB under its 600 kB warning. Split the messages by screen soon (noted in S06).
- The dev database now holds S07 test people (`s07-…@example.com`), their requests and two places named Ganesh Tailors 50 m apart.
- On the Android phone: the Suggest screen with the keyboard (the footer note hides while typing), the radio groups, and Call and Directions from a card.

**Notes for S08**
- `voteWeight()` already takes `localReputation` and `linkedToPlace`. `SuggestionsService.setHelpful` passes 0 and false: pass the real values once REP-01 exists.
- `suggestionScore()` already takes worked, accepted, confirmations and reports upheld. `SuggestionsService.rescore` fills only the vote weights: add the outcomes.
- `confirmedSuggestions` is set to 0 in `SuggestionsService.toDtos`.
- Matching helpers can reuse `RequestsService.nearby` (radius on geography, categories, the urgency windows).
- Helper preferences should take over "Categories you know" from the device (`FeedCategories`, key `wi.feedCategories.v1`).
- Accepting a suggestion moves the request from answered to resolved. `@Viewer()` serves any public route with fields for the viewer.
