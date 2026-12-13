# WhereIsIt - Roadmap

Status: Draft v0.1   Last updated: 2026-12-13

## Capacity assumption (dates depend on this; change it and re-plan)

- **Team:** 2 full-stack developers (Angular/Ionic and NestJS), a part-time product designer, and the founder as product owner and tester.
- **Sprints** of 2 weeks. Focus factor 0.7. 1 story point is about half a developer-day, so capacity is about **28 points per sprint**. Recalibrate after sprint 2 using actual velocity.
- **Calendar example:** starting Monday **4 Jan 2027** gives a closed beta around **mid-April 2027** and a public launch in city 1 around **mid-July 2027**. With one developer, expect roughly double. A third developer saves about 25-30%, not a third, because of coordination and fixed lead times.
- **Login change (2026-12-13, ADR-0006):** dropping Firebase added about 9 points to R1. Sprints 2-5 now run at 26-28 of 28 points, so R1 has little slack. If sprint 2 velocity comes in low, the Should items in S6 move to R3 before the beta date moves.

## Phases

| Phase | Weeks | Dates (if starting 4 Jan 2027) | Outcome | Exit criteria |
|---|---|---|---|---|
| **0 Discovery and design** | W1-3 | 4-22 Jan | We know whether people will ask and answer, and we have a tested prototype | Assumptions 1-3 in PRD §13 tested; prototype usability-tested with 5-8 people; ADRs 001-008 accepted; launch localities chosen |
| **1 Community MVP** | W4-15 | 25 Jan - 16 Apr | A newcomer in the launch localities can ask and get a trusted suggestion | Beta builds live on TestFlight and Play testing; analytics verified; at least 60% of beta requests answered within 24 h |
| **2 Vendor monetisation** | W16-21 | 19 Apr - 28 May | Businesses can claim listings, respond to requests and promote, and pay for it | 20 paying businesses in beta localities; nightly payment reconciliation clean for 2 weeks |
| **3 Trust, growth, launch** | W22-27 | 31 May - 9 Jul | Ready for the public in city 1 | Grievance process live; security review and load test passed; store listings approved |
| **Public launch, city 1** | W28 | from 12 Jul | | North-star metric tracked weekly |
| **4 Scale** | after launch | | City 2 playbook, chat, tips and finds, moving-in checklist, partners | Decided from launch metrics |

## Start in week 1: long lead times that block launch, not code

These run in parallel with Phase 0 and are on the critical path.

| Item | Why it takes time |
|---|---|
| Apple Developer Program, organisation account | Needs a D-U-N-S number for the company; can take weeks |
| Google Play Console, organisation account | Identity verification. Personal accounts must run a closed test with testers for 14 days before going to production, so register as an organisation. |
| Company and GST registration (if not done) | Needed for Razorpay and for invoicing businesses |
| Razorpay account and KYC | Needs the business entity, a bank account, and a live website with terms, privacy, refund and contact pages |
| Lawyer: terms, privacy policy, community guidelines, grievance process | Needed for beta sign-up, the store listings and Razorpay activation |
| Brand: trademark search, domain, store name availability | Renaming after launch is expensive |
| A Mac (or a cloud macOS CI runner) | iOS builds need Xcode, which only runs on macOS |
| Google Cloud OAuth clients (web, Android, iOS), a Firebase project used only for Android push, maps provider account | Quick, but the spikes depend on them |
| Meta Business verification and a WhatsApp Business number (directly or through a provider such as Gupshup or MSG91), plus approval of the code message template | Needed for the one-time phone check; verification can take days to weeks |
| Email sending: domain authentication (SPF, DKIM, DMARC) and Amazon SES production access | About a day once the domain exists; sign-in codes depend on it |

## Phase 0 plan (W1-3)

| Track | Work | Owner |
|---|---|---|
| Research | Interviews: 15-20 newcomers, 10 local helpers, 15-20 small businesses (including willingness to pay) | Founder |
| Concierge test | A WhatsApp "ask your neighbourhood" number in one locality for 2 weeks: forward requests by hand to 30 recruited locals and measure answer rate and speed | Founder |
| Design | Key flows and a clickable prototype (docs/design/UX.md); usability test with 5-8 people; visual identity and tokens | Designer |
| Tech spikes | Nx + Ionic + Capacitor shell running on a real Android phone and an iPhone; native Google and Apple sign-in through a Capacitor plugin, checked by NestJS; WhatsApp code delivery; Prisma vs Drizzle with PostGIS; maps provider pricing and coverage | Developers |
| Decisions | Accept ADRs 001-008; choose the launch city and localities; set pricing hypotheses | Founder and tech lead |

## Phase 1 sprint plan (W4-15)

| Sprint | Weeks | Goal | Stories (points) |
|---|---|---|---|
| S1 | W4-5 | The skeleton runs on all three platforms | FND-01..06 (24), AUTH-01 (3) = 27 |
| S2 | W6-7 | People can sign in, post a request and add a place | AUTH-02 (3), AUTH-06 (3), AUTH-07 (3), AUTH-03 (3), ASK-01 (5), ASK-04 (3), PLACE-01 (5), MOD-05 (1) = 26 |
| S3 | W8-9 | People can suggest places, and requests show trusted suggestions | AUTH-08 (3), PLACE-02 (3), PLACE-03 (3), ANS-01 (5), ANS-02 (1), ANS-03 (2), ANS-04 (2), FEED-01 (5), REP-02 (2) = 26 |
| S4 | W10-11 | The loop closes: helpers are notified and outcomes are recorded | NOTIF-01 (5), NOTIF-02 (3), NOTIF-05 (2), ANS-05 + NOTIF-03 (7), REP-01 (3), REP-04 v1 (3), AUTH-05 (3) = 26. First TestFlight and Play internal build. |
| S5 | W12-13 | Safe to open to real users | FEED-03 (5), MOD-01 (3), MOD-02 (5), MOD-03 basic (3), AUTH-04 (3), ADMIN-01 (3), ASK-03 (3), FEED-02 (3) = 28. Stretch: ASK-05 (3) |
| S6 | W14-15 | Beta-ready | BETA-01 accessibility and performance pass (5), BETA-02 store review fixes (3), BETA-03 beta onboarding and analytics QA (3). Should items: ASK-02, ANS-06, FEED-04, NOTIF-04, ADMIN-02 (13) = 24 |

Critical path: store accounts, then a beta build in S4, then store review, then beta in W16. In parallel: helper recruitment in the launch localities, which drives the answer rate.

## Phase 2 (W16-21) and Phase 3 (W22-27)

- **S7:** console shell, VEND-01..04, PLACE-05, ASK-06
- **S8:** BILL-01, BILL-02, BILL-03, Razorpay webhooks and reconciliation
- **S9:** BILL-04 (split into create/review and delivery/pacing), BILL-05, BILL-06, BILL-07, FEED-05
- **S10-S12:** GROW-01 public pages, GROW-02 and GROW-03, GROW-05 Hindi plus one regional language, REP-03, REP-04 v2, MOD-03 AI-assisted checks, MOD-04 grievance process, app integrity checks (Play Integrity, App Attest), security review, load test, launch marketing

Details and status: [BACKLOG.md](BACKLOG.md). Risks: [RISKS.md](RISKS.md).
