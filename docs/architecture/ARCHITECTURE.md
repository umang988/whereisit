# WhereIsIt - Architecture

Status: Draft v0.2. Decisions are **Proposed** until the founder accepts them. Accepted ones are marked **Accepted** below and have an ADR file in `docs/adr/`.
Last updated: 2026-12-13

## 1. Decisions at a glance

| ADR | Decision | Proposed choice | Why | Main alternative |
|---|---|---|---|---|
| 001 | Backend | **Accepted: Node.js + NestJS (TypeScript).** See `docs/adr/0001-backend-nestjs.md`. | One language across web, mobile and API, so types and validation are shared. NestJS's modules and dependency injection feel like Angular, so one team can work on both ends. Java isn't installed on the dev machine yet. | Spring Boot (Java 21): the right call if the team is stronger in Java. Everything below still applies. |
| 002 | Mobile and web client | **Accepted: Ionic Angular + Capacitor**: one codebase for the web app, Android and iOS. See `docs/adr/0002-client-ionic-capacitor.md`. | Reuses Angular skills and code. Capacitor gives native push, geolocation, camera, share and deep links. | Flutter or React Native (a second language and codebase); fully native apps (three codebases) |
| 003 | Repository | **Accepted: Nx monorepo**, classic layout (`project.json` per project, TypeScript path aliases). See `docs/adr/0003-nx-monorepo.md`. | Shared models, API client and UI. Builds and tests only what a change affects. One toolchain. | Separate repositories |
| 004 | Database | **Accepted: PostgreSQL with PostGIS** (pg_trgm when search needs it). Without Docker, development and tests use PGlite with PostGIS. See `docs/adr/0004-postgres-postgis.md`. | "Within 3 km" queries, full-text and typo-tolerant search, and a transactional credits ledger, all in one database | MongoDB (weaker for a money ledger) |
| 005 | ORM | **Accepted: Drizzle ORM** with drizzle-kit SQL migrations; PostGIS columns through small custom column types. See `docs/adr/0005-orm-drizzle.md`. | SQL-first for PostGIS queries; the same code runs on PGlite in tests; readable migrations | Prisma: no geometry type, so every location read and write would need raw SQL |
| 006 | Auth | **Accepted: our own auth in NestJS, no Firebase.** Sign in with Google, Apple or a 6-digit email code (Amazon SES). A phone is verified once, by WhatsApp code, before suggesting, voting or confirming. Sessions are our own: a short-lived JWT plus rotating refresh tokens. See `docs/adr/0006-own-authentication.md`. | No auth vendor; identities live in our database; WhatsApp suits Indian users; email codes are almost free and need no DLT registration; one phone per account keeps fake accounts expensive | Firebase Authentication: faster to set up, but SMS only, and a dependency on every login |
| 007 | Payments | **Razorpay** (orders, subscriptions, webhooks). Credits live in our own ledger, which is only ever appended to. | Built for India: UPI, subscriptions, GST invoices | Stripe (if launching outside India), Cashfree |
| 008 | Maps and geocoding | **MapLibre GL + a hosted tile and geocoding provider** (e.g. MapTiler, Ola Maps or Mappls), chosen in a spike on price and India coverage. Since S06: MapLibre is in the app; development uses OpenFreeMap's style (`app-settings.ts`), and geocoding goes through the API's `Geocoder` port, answered by locality names until the provider is chosen | Avoids Google Maps Platform costs and its restrictions on storing data | Google Maps Platform (best place data, highest cost) |
| 009 | Push | **Accepted: FCM for Android only** (a Firebase project used for nothing else), APNs directly for iOS, standard Web Push (VAPID) for the web app. `@capacitor/push-notifications` on devices. See `docs/adr/0009-push-delivery.md`. | Android push goes through FCM whichever service sends it; iOS and the web don't need it | FCM for every platform; OneSignal (still uses FCM on Android) |
| 010 | Background jobs | **Redis + BullMQ** | Notification fan-out, outcome prompts, image processing, moderation | SQS, RabbitMQ |
| 011 | Search | **Postgres full-text search + pg_trgm** in R1. Meilisearch or OpenSearch only when needed. | No extra infrastructure early | |
| 012 | Media | **S3-compatible storage** (AWS S3 Mumbai or Cloudflare R2). Uploads go straight from the app via presigned URLs; a worker resizes images and strips EXIF. Until the worker exists (S08) the API processes each image when the upload is completed; development stores files on local disk. | Cheap, and file uploads never pass through the API | |
| 013 | Hosting | **AWS ap-south-1 (Mumbai)**: Docker on ECS Fargate with RDS Postgres and ElastiCache. A single VM with Docker Compose is fine for the closed beta. | Low latency in India and simpler data-protection posture | GCP Mumbai, DigitalOcean Bangalore |
| 014 | API style | **REST + OpenAPI**, with a typed Angular client generated from it | Simple, cacheable, mobile-friendly | GraphQL |
| 015 | Vendor purchases | **Web portal only**; no in-app purchase in the mobile app | Store billing rules and fees (PRD §10) | Apple and Google in-app purchase |
| 016 | Public pages for search engines | **A separate Angular SSR site in R3**, sharing libraries | Ionic's UI is built for apps; server-rendered public pages are simpler to get indexed | Server-rendering the Ionic app |

## 2. System context

```mermaid
flowchart LR
  subgraph Clients
    APP["Ionic app<br/>Android / iOS / web"]
    CON["Console (web)<br/>vendor portal + admin"]
    SITE["Public site (R3)<br/>Angular SSR"]
  end
  API["NestJS API<br/>modular monolith"]
  WRK["Worker<br/>BullMQ jobs"]
  PG[("PostgreSQL<br/>+ PostGIS")]
  RD[("Redis")]
  OBJ[("Object storage")]
  IDP["Google / Apple<br/>sign-in"]
  SES["Amazon SES<br/>email codes"]
  WA["WhatsApp Business<br/>phone codes"]
  PUSH["FCM (Android)<br/>APNs (iOS), Web Push"]
  RZP["Razorpay"]
  MAP["Map tiles<br/>+ geocoding"]

  APP --> API
  CON --> API
  SITE --> API
  APP --> MAP
  APP -- "sign in" --> IDP
  API -- "verify token" --> IDP
  API --> SES
  API --> WA
  API --> PG
  API --> RD
  API -- "presign" --> OBJ
  APP -- "upload" --> OBJ
  WRK --> PG
  WRK --> RD
  WRK --> PUSH
  WRK --> OBJ
  API -- "orders" --> RZP
  RZP -- "webhooks" --> API
```

## 3. Repository layout (Nx)

```
whereisit/
  apps/
    app/            Ionic Angular: web app + Capacitor android/ and ios/ projects
    console/        Angular web: /vendor (business portal) and /admin (moderation, ops), role-guarded
    api/            NestJS HTTP API
    worker/         NestJS standalone app for queue workers (shares modules with api)
    site/           Angular SSR public pages (R3)
  libs/
    shared/models       DTOs, enums, validation schemas shared by front and back end
    shared/api-client   typed client generated from OpenAPI
    ui/tokens           design tokens (CSS custom properties mapped to Ionic variables)
    ui/components       shared presentational components (TrustLine, SponsoredLabel, ...)
    app/feature-*       ask, answer, place, feed, profile, auth
    console/feature-*   vendor-*, admin-*
    api/*               backend modules (section 4)
  infra/            docker-compose for local dev, infrastructure as code later
  docs/             product, architecture, design, pm, adr
```

## 4. Backend modules (NestJS modular monolith)

Each module owns its tables. Modules talk through services or domain events, never by reaching into each other's tables. That keeps the option open of splitting one out later.

| Module | Responsibility |
|---|---|
| auth | Google and Apple token checks, email codes, sessions and refresh-token rotation, one-time phone check, account linking, roles (`user`, `vendor_owner`, `moderator`, `admin`), app integrity checks (R3) |
| users | Profile, time in the city, preferences, device tokens, account deletion and anonymisation |
| geo | Cities, localities (polygons), mapping a point to its locality, distance bands |
| catalog | Category tree and synonyms (used to suggest a category) |
| requests | Create, edit, close, find similar, rate limits |
| suggestions | Suggestions, votes, accept, outcomes, confirmations (S07 built suggestions and votes) |
| places | Community places, duplicate detection and merging, edit suggestions, claims |
| reputation | Reputation events and per-city scores |
| ranking | Suggestion and place scores (PRD §9) |
| feed | "Can you help?" feed, category browse, insertion of sponsored slots |
| search | Full-text and trigram search across requests and places |
| notifications | Matching helpers to requests, fan-out, digests, outcome prompts |
| moderation | Reports, review queue, actions, automatic checks, audit log, blocks |
| vendors | Business accounts, verification documents and review |
| billing | Plans, subscriptions, credits ledger, Razorpay, invoices, webhooks |
| promotions | Sponsored posts, targeting, spending each day's budget evenly, impressions |
| leads | Business responses to requests |
| media | Presigned uploads, processing, EXIF stripping |
| analytics | Server-side events to the product analytics tool (e.g. PostHog) |

## 5. Data model (core)

```mermaid
erDiagram
  CITY ||--o{ LOCALITY : contains
  USER ||--o{ REQUEST : posts
  LOCALITY ||--o{ REQUEST : "located in"
  CATEGORY ||--o{ REQUEST : classifies
  REQUEST ||--o{ ANSWER : receives
  USER ||--o{ ANSWER : writes
  ANSWER }o--o| PLACE : recommends
  CATEGORY ||--o{ PLACE : classifies
  ANSWER ||--o{ VOTE : gets
  USER ||--o{ VOTE : casts
  REQUEST ||--o| OUTCOME : "resolved by"
  PLACE ||--o{ CONFIRMATION : "confirmed by"
  USER ||--o{ REPUTATION_EVENT : earns
  USER ||--o{ VENDOR : owns
  VENDOR ||--o{ PLACE : claims
  VENDOR ||--o{ SUBSCRIPTION : has
  VENDOR ||--o{ LEDGER_ENTRY : wallet
  PAYMENT ||--o{ LEDGER_ENTRY : funds
  VENDOR ||--o{ PROMOTION : runs
  VENDOR ||--o{ LEAD_RESPONSE : sends
  REQUEST ||--o{ LEAD_RESPONSE : receives
  USER ||--o{ REPORT : files
  USER ||--o{ USER_IDENTITY : "signs in with"
  USER ||--o{ AUTH_SESSION : has
  USER ||--o{ DEVICE : uses
```

Key columns. All tables have `id` (UUID v7), `created_at` and `updated_at`.

| Table | Notable columns |
|---|---|
| users | `email?` (verified, unique), `email_verified_at`, `phone_enc?` (AES-256-GCM with `FIELD_ENCRYPTION_KEY`), `phone_hash?` (unique HMAC of the number, for lookup), `phone_verified_at`, `display_name`, `roles` (array), `home_city_id` (follows the locality), `home_locality_id`, `in_city_since` (first of the month), `born_here`, `terms_version`, `terms_accepted_at`, `status` (active, suspended), `deleted_at`. S03 created the email, name, roles and status columns; S04 the home area, time in the city, phone and terms columns; S05 `photo_media_id` (the profile photo). `deleted_at` arrives with AUTH-04. |
| user_identities | `user_id`, `provider` (google, apple, email), `provider_subject`, `email`; unique (`provider`, `provider_subject`) |
| auth_sessions | One row per refresh token: `user_id`, `family_id` (one sign-in on one device), `refresh_token_hash` (SHA-256, unique), `expires_at`, `rotated_at`, `revoked_at`, `revoked_reason`. `device_id` joins when the devices table exists (S08). |
| otp_challenges | `purpose` (sign_in, verify_phone), `channel` (email, whatsapp), `destination_hash` and `code_hash` (HMAC-SHA256 with a server secret), `user_id?` (the account a phone check is for), `attempts`, `expires_at`, `consumed_at`. Only the newest code for a destination (and account, for phone checks) is accepted. |
| localities | `city_id`, `name`, `boundary geography(MultiPolygon)`, `centroid geography(Point)` |
| requests | `author_id`, `client_ref` (unique per author: a repeated post returns the first), `city_id`, `locality_id`, `location geography(Point)` (the locality's centre; never returned to clients), `title`, `body`, `category_id`, `urgency` (today, this_week, whenever), `budget_inr`, `photo_id` (unique), `status` (open, answered, resolved, closed, removed), `flags` (phone_number, link, email: posted, but for review), `suggestions_count` (S07; the first suggestion moves the status from open to answered). S05 created the rest; `allow_business_responses` (R2), `resolved_suggestion_id` and `search tsvector` arrive with their stories. A gist index on `location::geography` serves the feed's radius queries. |
| suggestions | `request_id`, `author_id`, `client_ref` (unique per author), `body`, `place_id?` (one visible suggestion per place per request), `knowledge_source` (regular, once, heard), `affiliation` (none, owner_or_staff, family_or_friend), `score` (PRD §9, kept up to date on each vote), `helpful_count`, `status` (visible, removed). Named after the glossary (UX §6), not "answers" (S07). |
| places | `name`, `category_id`, `location geometry(Point, 4326)` (gist index on `location::geography` for distance queries), `address_text`, `city_id`, `locality_id`, `phone_enc`, `hours jsonb` (opens, closes, closed days), `photo_id`, `created_by` (never returned by the API), `client_ref`, `claimed_vendor_id?` (R2), `status` (active, closed, merged, removed), `merged_into_id`, `confirmations_count`, `last_confirmed_at`, `checked_at`, `flags` |
| suggestion_votes | primary key (`user_id`, `suggestion_id`), `weight` (fixed when the vote is cast, PRD §9) |
| outcomes | `request_id` (primary key), `suggestion_id?`, `result` (worked, partly, no, elsewhere), `note` |
| confirmations | unique (`user_id`, `place_id`), `suggestion_id?`, `source` (outcome, manual) |
| reputation_events | `user_id`, `city_id`, `kind`, `delta`, `ref_type`, `ref_id`. A `user_city_reputation` table holds the rolled-up totals. |
| vendors | `owner_user_id`, `legal_name`, `display_name`, `gstin?`, `kyc_status`, `verified_at` |
| subscriptions | `vendor_id`, `plan_id`, `razorpay_subscription_id`, `status`, `current_period_end` |
| ledger_entries | `vendor_id`, `credits` (+/-), `kind` (purchase, plan_grant, lead_spend, promo_spend, refund, adjustment), `ref_type`, `ref_id`, `idempotency_key` (unique), `balance_after`. Rows are only ever inserted, never updated or deleted. |
| payments | `vendor_id`, `razorpay_order_id`, `razorpay_payment_id`, `amount_paise`, `gst_paise`, `status`, `invoice_no` |
| promotions | `vendor_id`, `place_id`, `creative jsonb`, `locality_ids`, `category_ids`, `starts_at`, `ends_at`, `daily_budget_credits`, `status` (draft, in_review, live, paused, ended, rejected) |
| lead_responses | unique (`request_id`, `vendor_id`), `body`, `price_quote?`, `credits_spent`, `status` |
| reports, moderation_actions, blocks | Target type and id, reason, status, moderator, audit trail |
| devices, notifications | `platform` (android, ios, web), `push_provider` (fcm, apns, webpush), `push_token`, last seen; the in-app notification list |
| media | `owner_id`, `purpose` (request_photo, avatar, place_photo), `status` (pending, ready, rejected, deleted), `declared_type`, `declared_bytes`, `object_key`, `width`, `height`, `byte_size`, `attached_at`. Every ready image is a re-encoded WebP with no metadata, so there is no `exif_stripped` flag. |

## 6. Key flows

### Sign in (ADR-0006)
1. **Google or Apple:** the app gets an ID token from the native sign-in (or the web button) and sends it to the API. The API checks the signature, the audience (our client IDs), the issuer, the expiry and, for Apple, the nonce.
2. **Email code:** `POST /auth/email/start` sends a 6-digit code through SES. It answers the same way whether or not the email has an account, and is rate-limited per email and network address. The code is stored hashed and is valid for 10 minutes. `POST /auth/email/verify` allows 5 attempts.
3. The API looks up the identity (provider + subject). If there is none, it links to an existing user with the same verified email, or creates a new user. Apple's private relay addresses won't match an existing email; that's expected.
4. It issues a 15-minute access token (JWT, HS256) and a 60-day opaque refresh token. Every refresh issues a new refresh token; reusing an old one revokes that device's whole session family. A token rotated less than 30 seconds earlier gets `refresh_token_superseded` instead, without revoking: that is two refreshes racing (two tabs, a retry), not theft. Mobile asks for the refresh token in the response body (`tokenTransport: 'body'`) and keeps it in the iOS Keychain or Android Keystore through a secure-storage plugin. The web gets an httpOnly, Secure, SameSite=Strict cookie scoped to `/api/auth`, so the web app and the API must be on the same site.
5. Every API route needs a valid access token unless it is marked public; role checks use the roles carried in the token.

### Phone check (once per account)
1. Triggered by the first suggestion, vote or confirmation. The pending action is kept and completes after verification.
2. `POST /me/phone/start` sends a 6-digit code through an approved WhatsApp authentication template. Indian (+91) numbers only at launch. Limits per phone, account and network address, plus a daily spending alert with the provider.
3. `POST /me/phone/verify`: if the number's hash already belongs to another account, refuse and point to support. Otherwise set `phone_verified_at`. Outcomes this person recorded earlier start counting toward ranking now.

### New request, then notify nearby helpers
1. The API checks the content (rate limit, profanity, personal data), suggests a category if none was picked, saves the request, and emits `request.created`.
2. The worker finds candidate helpers: their notification preferences include the category; their home or recent locality is within their radius (`ST_DWithin`); they aren't the author and haven't blocked each other; they're under their daily cap. Candidates are ranked by local reputation and recent activity.
3. Push to the top 20. If nothing has arrived after 1 h, widen the radius and notify the next group. In R2, matching businesses get a "new lead" notification, but only if `allow_business_responses` is on.

### Outcome loop: what makes the trust model work
1. Triggered by the asker accepting a suggestion, or by a delay based on urgency (1, 4 or 7 days).
2. Push: "Did it work out?" The answer is stored as an `outcome`.
3. If it worked: add a confirmation for the place, write reputation events for the suggester, and recompute the suggestion and place scores.

### Business responds to a lead (one database transaction)
1. Check that the request is open, allows businesses, and hasn't already had a response from this business.
2. Insert a ledger debit with idempotency key `lead:{request_id}:{vendor_id}`, checking the balance under a row lock on the vendor.
3. Insert the `lead_response` and notify the asker.
4. If moderation removes the request as spam within 24 h, insert a refund ledger entry.

### Payment
1. The server creates a Razorpay order. The client opens Razorpay checkout on the web portal.
2. The Razorpay webhook arrives; we verify its signature, then mark the payment captured. Credit the ledger or activate the subscription, then generate the GST invoice. All steps are safe to run twice.
3. The client's success callback is only used to update the UI. It is never treated as proof of payment.
4. A nightly job reconciles our payments against Razorpay settlements and alerts on any mismatch.

## 7. Trust and abuse controls

- **Real accounts:** signing in needs Google, Apple or a verified email. Suggesting, voting and confirming need a phone verified once, with one account per phone. Nothing from an account without a verified phone counts toward ranking. From R3, Play Integrity (Android) and App Attest (iOS), checked by our API, confirm that calls come from the genuine app.
- **Rate limits** per user, device and IP, kept in Redis, including tight limits on email and WhatsApp codes so nobody can run up the messaging bill.
- **Linkage graph:** a business owner's phone, devices and payment details are linked to user accounts. Votes and confirmations from linked accounts count for nothing. A linked account suggesting the business without disclosing the connection is sent to review.
- **New-account sandbox:** a new user's first 3 suggestions rank lower and are spot-checked.
- **Content checks:** phone numbers and links are only allowed in place details, not in suggestion text. In R3, AI-assisted classification feeds the moderation queue; a human always makes the final call on removals.
- **Paid content is never ranked as community content:** it is a separate query and a separate section of the UI.

## 8. Security and privacy

- Phone numbers are encrypted at the application level (key held in a KMS) and hashed for lookup. User coordinates never leave the API; clients receive the locality and a distance band.
- Sign-in and phone codes are stored only as hashes and expire after 10 minutes. Refresh tokens are stored hashed on the server and in secure storage on the device.
- EXIF (including GPS) is stripped from every uploaded image before it becomes public.
- Role guards plus ownership checks on every write. Admin and moderator actions are written to an audit log.
- Input validation on every DTO. Secure headers (helmet), a content security policy on the web, a CORS allowlist, secrets kept in a secrets manager, dependency and container scanning in CI.
- Account deletion: personal data is removed and content anonymised by a background job within the published deadline.

## 9. Environments, CI/CD and observability

- **Environments:** local (Postgres + PostGIS through Docker Compose, or PGlite without Docker; Redis joins in S08; media goes to a local folder, or any S3-compatible bucket), dev, staging, production.
- **CI (GitHub Actions):** lint, type-check, unit tests, and build only the affected projects. End-to-end tests with Playwright against the web build. Android builds with Gradle. **iOS builds need macOS and Xcode.** The team is on Windows, so plan for a Mac (a Mac mini is enough) or a cloud macOS CI runner from W4.
- **Releases:** TestFlight and Play internal testing for the beta. Database migrations run as a separate step before the app rolls out.
- **Observability:** Sentry for errors in the app, console and API. OpenTelemetry traces. Structured JSON logs. Uptime checks. Product analytics (e.g. PostHog) using the event names from PRD §6.

## 10. Scaling path

R1 and R2: one API, one worker, one Postgres (with a read replica when needed) and Redis. That is comfortably enough for several cities. Later, in this order, only when metrics show the need: move search to Meilisearch or OpenSearch, put media behind a CDN, partition the analytics and event tables, and split notifications into its own service.

## 11. Local development prerequisites

Node 26, Docker Desktop (optional: a no-Docker database is built in), Android Studio (for Android builds), a Mac with Xcode (for iOS builds), Google Cloud OAuth client IDs, a Sign in with Apple service ID and an APNs key, a Firebase project for Android push only, Amazon SES (or a local mail catcher such as Mailpit for development), a WhatsApp Business test number, a Razorpay test account, and a maps provider API key.
