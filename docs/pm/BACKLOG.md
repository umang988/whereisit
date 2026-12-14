# WhereIsIt - Backlog

Story details and acceptance criteria: [docs/product/PRD.md](../product/PRD.md) §8. Points: 1 point is about half a developer-day. Split anything of 8 points or more before it becomes Ready.
Status values: Idea, Ready, In progress, In review, Done, Dropped (with reason).

| ID | Story | Pri | Pts | Status | Release | Sprint |
|---|---|---|---|---|---|---|
| FND-01 | Nx monorepo, lint/test/build CI, dev/staging environments | Must | 5 | Done (S01; staging comes with deployment) | R1 | S1 |
| FND-02 | Design tokens mapped to Ionic, base components, light/dark | Must | 5 | Done (S02; colour and type values are placeholders until the visual identity is set) | R1 | S1 |
| FND-03 | NestJS API skeleton, Postgres+PostGIS, migrations, generated OpenAPI client | Must | 5 | Done (S01 API; S02 typed client built on the shared DTOs instead of generated from OpenAPI, see S02 log) | R1 | S1 |
| FND-04 | Seed launch city, localities (polygons), categories and synonyms | Must | 3 | In progress (dev seed done; real polygons when the launch city is chosen) | R1 | S1 |
| FND-05 | Capacitor Android and iOS builds on real devices, deep links | Must | 3 | In progress (S02: projects and `whereisit://` deep links done; Android checked on a Galaxy S22, Android 16; iOS needs a Mac; https links need the domain) | R1 | S1 |
| FND-06 | Sentry, structured logs, analytics event pipeline | Must | 3 | Idea | R1 | S1 |
| AUTH-01 | Browse without an account; city and locality picker | Must | 3 | Done (S02) | R1 | S1 |
| AUTH-02 | Sign in with Google or Apple (no Firebase) | Must | 3 | In progress (S03: API checks Google and Apple tokens. S04: native plugin and web buttons, shown only once the client IDs are set: Google on Android and the web, Apple on iOS and the web. Untested with real accounts until the OAuth client IDs exist) | R1 | S2 |
| AUTH-06 | Sign in with an email code | Must | 3 | Done (S03 API; S04 code screen with one-time-code autofill and paste. SES production access is external setup) | R1 | S2 |
| AUTH-07 | Sessions with rotating refresh tokens; account linking | Must | 3 | Done (S03 API and account linking; S04: Keystore and Keychain storage, httpOnly cookie on the web, refresh interceptor, sign out and sign out on all devices in Profile; checked on an Android phone) | R1 | S2 |
| AUTH-03 | Profile with time in the city | Must | 3 | Done (S04: name, home area, time in the city or born here, set at first sign-in and in Edit profile. S05: profile photo added, changed or removed in Edit profile, cropped square with its metadata stripped, shown in the Profile header and next to requests) | R1 | S2 |
| ASK-01 | Post a request | Must | 5 | Done (S05: Ask screen with a category suggested from synonyms, the browsing area by default, urgency, optional photo and budget; sign-in and a name asked for only at Post; draft kept on the device and posted when back online; request page; Home lists the area's requests. Seen on Home 1.5 s after posting in a browser check) | R1 | S2 |
| ASK-04 | Rate limits and content checks | Must | 3 | Done (S05: 5 requests an hour per account, counted in the database; profanity in English, Hinglish and Devanagari blocked; phone numbers, links and emails posted but flagged on the request. The queue that shows the flags is MOD-02, S09) | R1 | S2 |
| PLACE-01 | Add a place that isn't listed | Must | 5 | Done (S06: name, category suggested from the name, pin by moving or tapping the map, "Use my location" or area search, optional address, phone, hours and photo; needs a verified phone; 10 an hour and 30 a day per account. Search finds localities until the geocoding provider is chosen, ADR-008) | R1 | S2 |
| MOD-05 | Community guidelines and terms acceptance | Must | 1 | In progress (S04: accepted by continuing at every sign-in, version recorded; terms and guidelines pages. The text is a draft for founder and lawyer review; link from the report flow in S09) | R1 | S2 |
| PLACE-02 | Place page | Must | 3 | In progress (S06: name, category and area, confirmation count, call, directions, photo, address, phone, hours, map and "last checked"; merged places open the place they joined. S07: "What locals say" quotes suggestions of the place, newest first, with how they know and any connection. Requests it solved arrive with S08, report with S09) | R1 | S3 |
| PLACE-03 | Catch duplicate places | Must | 3 | Done (S06: a similar name within 100 m, spelling variants such as Lakshmi and Laxmi included, is offered while typing and again by the API before a place is created; "No, it's a different place" adds it anyway. Merging places already added twice needs the admin console, S09 or later) | R1 | S3 |
| ANS-01 | Suggest a place or give advice | Must | 5 | Done (S07: Suggest screen with places of the request's category nearby, search by name, or a new place added without leaving; advice without a place; one suggestion per place per request, pointing to the one already there; needs a verified phone; draft kept on the device and posted when back online; 3 per person per request and 20 an hour; phone numbers, links and emails refused in the text) | R1 | S3 |
| ANS-02 | How do you know (required) | Must | 1 | Done (S07: required; worded for a place or for advice; shown in the trust line) | R1 | S3 |
| ANS-03 | Disclose a connection | Must | 2 | In progress (S07: required when a place is chosen; shown as a label before the suggestion and the quote. The penalty and review for an undisclosed connection need business links (R2) and moderation (S09)) | R1 | S3 |
| ANS-04 | Mark a suggestion helpful (weighted) | Must | 2 | Done (S07: verified phone, once per suggestion, not your own; shown at once and put back if refused; weight per PRD §9 fixed at the vote, 0 for accounts under 7 days. Local reputation counts as 0 until REP-01 (S08); the business-link check applies once businesses exist (R2)) | R1 | S3 |
| FEED-01 | "Can you help?" feed | Must | 5 | Done (S07: open requests within 5 km of the browsing area, unanswered first, then newest; "Show requests farther away" widens to 15 km; categories you know, kept on the device until helper preferences (S08); distance shown for other areas) | R1 | S3 |
| REP-02 | Trust line on suggestions | Must | 2 | In progress (S07: distance band between home and request areas, time in the city, how they know. The count of confirmed suggestions is in place and stays 0 until outcomes (S08)) | R1 | S3 |
| AUTH-08 | Verify a phone once (WhatsApp code) | Must | 3 | Done (S04: WhatsApp code, +91 only, one account per phone, limits per phone, account and address; the action resumes after verifying; checked on an Android phone. Before launch, the Cloud API sender needs Meta's approved template and a WhatsApp Business number) | R1 | S3 |
| NOTIF-01 | Notify nearby helpers, widening the radius | Must | 5 | Idea | R1 | S4 |
| NOTIF-02 | Suggestion, acceptance and confirmation notifications | Must | 3 | Idea | R1 | S4 |
| ANS-05 | Accept and outcome loop (includes NOTIF-03) | Must | 7 | Idea | R1 | S4 |
| REP-01 | Local reputation v1 | Must | 3 | Idea | R1 | S4 |
| REP-04 | Vote weighting v1 (new and linked accounts count for nothing) | Must | 3 | Idea | R1 | S4 |
| AUTH-05 | Notification preferences | Must | 3 | Idea | R1 | S4 |
| NOTIF-05 | Push delivery: FCM (Android), APNs (iOS), Web Push | Must | 2 | Idea | R1 | S4 |
| FEED-03 | Search across requests and places | Must | 5 | Idea | R1 | S5 |
| MOD-01 | Report and block | Must | 3 | Idea | R1 | S5 |
| MOD-02 | Moderation queue and audit log | Must | 5 | Idea | R1 | S5 |
| MOD-03 | Automatic checks: spam, profanity, personal data | Must | 3 | In progress (S05: profanity blocked and personal data flagged on requests, photo metadata stripped. Spam checks, suggestions and the review queue in S09) | R1 | S5 |
| AUTH-04 | Delete account in the app and on the web | Must | 3 | Idea | R1 | S5 |
| ADMIN-01 | Cities, localities, categories, launch switches | Must | 3 | Idea | R1 | S5 |
| ASK-03 | Edit, close, mark found | Must | 3 | Idea | R1 | S5 |
| FEED-02 | My activity | Must | 3 | Idea | R1 | S5 |
| ASK-05 | Share a request to WhatsApp | Should | 3 | Idea | R1 | S5 stretch |
| BETA-01 | Accessibility (WCAG 2.2 AA) and performance pass | Must | 5 | Idea | R1 | S6 |
| BETA-02 | Store submission and review fixes | Must | 3 | Idea | R1 | S6 |
| BETA-03 | Beta onboarding and analytics QA | Must | 3 | Idea | R1 | S6 |
| ASK-02 | Similar answered requests before posting | Should | 3 | Idea | R1 | S6 |
| ANS-06 | "Worked for me too" | Should | 2 | Idea | R1 | S6 |
| FEED-04 | Browse a category near me | Should | 3 | Idea | R1 | S6 |
| NOTIF-04 | Daily digest for top helpers | Should | 2 | Idea | R1 | S6 |
| ADMIN-02 | Metrics dashboard | Should | 3 | Idea | R1 | S6 |
| PLACE-04 | Suggest an edit to a place | Should | 3 | Idea | R1 | S6 or R3 |
| ANS-07 | Clarifying questions on a request | Could | 3 | Idea | R3 | |
| CON-01 | Console web app shell, roles, vendor and admin areas | Must | 5 | Idea | R2 | S7 |
| VEND-01 | Business sign-up and verification queue | Must | 5 | Idea | R2 | S7 |
| VEND-02 / PLACE-05 | Claim an existing place | Must | 5 | Idea | R2 | S7 |
| VEND-03 | Business profile (paid plans only) | Must | 3 | Idea | R2 | S7 |
| VEND-04 | Verified business badge | Must | 2 | Idea | R2 | S7 |
| ASK-06 | Per-request switch for business responses | Must | 2 | Idea | R2 | S7 |
| BILL-01 | Plans, subscriptions, GST invoices | Must | 5 | Idea | R2 | S8 |
| BILL-02 | Credits wallet and ledger | Must | 5 | Idea | R2 | S8 |
| BILL-03 | Respond to a lead (spends credits; refund on spam) | Must | 5 | Idea | R2 | S8 |
| BILL-04 | Sponsored posts (split before Ready) | Must | 8 | Idea | R2 | S9 |
| BILL-05 | Demand insights for businesses that haven't paid | Should | 3 | Idea | R2 | S9 |
| BILL-06 | Business analytics | Should | 3 | Idea | R2 | S9 |
| BILL-07 | Refunds, disputes, admin adjustments | Must | 3 | Idea | R2 | S9 |
| FEED-05 | Sponsored cards in the feed | Must | 3 | Idea | R2 | S9 |
| GROW-01 | Public pages for search engines (Angular SSR site) | Must | 8 | Idea | R3 | |
| GROW-02 | Ambassador programme | Should | 3 | Idea | R3 | |
| GROW-03 | Referrals | Should | 3 | Idea | R3 | |
| GROW-04 | Partner starter packs | Could | 5 | Idea | R3 | |
| GROW-05 | Hindi plus one regional language | Should | 8 | Idea | R3 | |
| REP-03 | Local guide levels and badges | Should | 3 | Idea | R3 | |
| REP-04 v2 | Catch voting rings and collusion | Must | 5 | Idea | R3 | |
| MOD-03 v2 | AI-assisted moderation queue | Should | 5 | Idea | R3 | |
| MOD-04 | Grievance officer and complaint tracking | Must | 3 | Idea | R3 | |
| SEC-01 | App integrity checks (Play Integrity, App Attest), security review, load test | Must | 5 | Idea | R3 | |
