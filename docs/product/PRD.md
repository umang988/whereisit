# WhereIsIt - Product Requirements

Status: Draft v0.2   Owner: Founder   Last updated: 2026-12-13

"WhereIsIt" is the working name. Items marked **Proposed:** are recommendations that still need the founder's sign-off. Everything about users' behaviour is a hypothesis until Phase 0 discovery tests it.

## 1. Summary

WhereIsIt helps people who have just moved to a city find the things and services they need, by asking people who live nearby. Locals suggest the right place, including small businesses that have no online presence. Using it is free for everyone. Businesses pay for everything they publish: their listing, their responses to requests and their promotions.

## 2. Problem

- **Newcomers don't know where anything is.** Maps and search only show businesses that put themselves online. Many of the most useful local businesses aren't there or are hard to find: tailors, cobblers, key makers, tiffin services, repair technicians, domestic help, and shops that stock one specific item.
- **Online reviews are hard to trust.** Ratings can be bought, stars carry no context, and you can't tell whether the reviewer is anything like you.
- **Today's workaround is scattered.** People ask colleagues, neighbours, building WhatsApp groups and city subreddits or Facebook groups. The answers can't be searched, disappear within a day, and depend on already being in the right group, which newcomers aren't.

## 3. Personas

| Persona | Goal | When they open the app | Fears |
|---|---|---|---|
| **Newcomer**: 20s to 30s, moved for a job or study, renting in an unfamiliar area | Get everyday needs sorted fast without being cheated | A specific need right now: "plumber today", "where to buy a gas stove" | Overpaying, an unreliable or unsafe service, losing a weekend |
| **Local helper**: years in the city, knows the neighbourhood | Help, recognition, being "the person who knows" | A notification that someone nearby needs something they know | Spam, wasted time, being used by businesses |
| **Small business**: tailor, tiffin service, AC repair; little or no web presence | More nearby customers | Sees people nearby asking for exactly what they sell | Paying without getting customers |
| **Moderator** (internal) | Keep content trustworthy with little effort | Report queue, vendor verification | Being overwhelmed, legal exposure |
| **Adversary** | Game the system | Always | n/a. Examples: a vendor posing as a user to recommend itself, fake accounts upvoting, scam services (fake movers and packers are a known pattern), harassment |

## 4. Jobs to be done

1. When I've just moved and need something specific, I want to ask people who live near me, so I can get it from a reliable, fairly priced place.
2. When I'm unsure whether a recommendation is genuine, I want to see who made it and whether it worked for others, so I can decide quickly.
3. When I know a good local place, I want to share it with someone who needs it, so I can help and be recognised for it.
4. When people nearby need what I sell, I want to reach them at that moment, so I can win customers who would never find me on Google.

## 5. Differentiation: the trust model

Trust comes from evidence that a recommendation worked, and from how close the recommender lives. It does not come from star ratings.

1. **Ask first, search second.** The product works even when the answer isn't online anywhere. The community can add places that aren't listed anywhere: a map pin, a phone number and a photo.
2. **Suggestions carry evidence.** Each one shows how far away the person lives, how long they've lived in the city, how they know ("I go there regularly", "been once", "a friend told me") and their track record.
3. **Outcomes outweigh votes.** A few days after posting, the asker is asked "Did it work out?" A "yes" counts far more than upvotes. A place shows "confirmed by 7 people", not 4.3 stars.
4. **A hard wall between community and paid content.** Businesses never answer as community members. Business responses and promotions appear in a separate, labelled section and never affect community ranking. Paying buys visibility, never credibility.
5. **Reputation is local and earned.** Reputation is earned separately in each city, mostly from confirmed outcomes. Votes from new accounts, or from accounts without a verified phone, count for nothing.

## 6. Goals, metrics, non-goals

**North-star metric:** requests resolved per week, meaning requests where the asker reports that a suggestion worked.

| Input metric | Target in launch localities | Event |
|---|---|---|
| Requests with at least one community suggestion within 24 h | 70% or more | `request_posted`, `suggestion_posted` |
| Median time to first suggestion | Under 2 h | same |
| Weekly active helpers per launch locality | 30 or more | `suggestion_posted` |
| Askers who answer "Did it work?" | 35% or more | `outcome_recorded` |
| Claimed listing to paying vendor (from R2) | 10% | `vendor_payment_captured` |

**Guardrails:** removed content under 2% of posts. Sponsored items 20% or less of feed impressions. Answers flagged as undisclosed vendor promotion are tracked and investigated. Newcomer 30-day retention must not drop when sponsored content launches.

**Non-goals for the first year:**
- Booking or paying for services through the app (no escrow, no delivery). We connect people; we don't run transactions.
- A general city social network, chat rooms or news.
- Star-rating reviews.
- Scraping or importing listings from Google, Justdial or similar. This is a legal risk, and imported listings would carry none of our trust signals.
- Launching in many cities at once.

## 7. Scope by release

| Release | Theme | Scope |
|---|---|---|
| **R0** | Discovery and prototype | Interviews, a manual test run on WhatsApp in one locality, a clickable prototype, technical spikes. No production code. |
| **R1** | Community MVP: closed beta in 1 city, 3-5 localities | AUTH, ASK, ANSWER, PLACE, FEED, NOTIF, REP v1, MOD, basic search, ADMIN |
| **R2** | Vendor monetisation | VEND, BILL: verification, claiming listings, plans, credits wallet, lead responses, sponsored posts, Razorpay, GST invoices |
| **R3** | Trust, growth, public launch | Reputation v2, anti-fraud, public pages that search engines can index, ambassadors and referrals, Hindi plus one regional language |
| Later | Scale | More cities, in-app chat, "Tips and finds" posts, a moving-in checklist (gas, internet, address registration), relocation partners, AI summaries of suggestions |

## 8. Epics and user stories

Priority uses MoSCoW: Must, Should, Could. Acceptance criteria are summarised here; write the full Given/When/Then when a story becomes Ready.

### AUTH: onboarding and accounts
| ID | Story | Key acceptance criteria | Pri | Rel |
|---|---|---|---|---|
| AUTH-01 | Browse without an account | Pick a city, then a locality (by GPS or manually). Requests and places can be read. Sign-in is only asked for at the first post, suggestion or vote; the phone check only at the first suggestion, vote or confirmation. | Must | R1 |
| AUTH-02 | Sign in with Google or Apple | Native sign-in on Android and iOS, the standard buttons on the web. The API checks the token with Google or Apple before creating a session. Sign in with Apple is offered on iOS. No Firebase (ADR-0006). | Must | R1 |
| AUTH-03 | Profile | Name, photo, home locality, "in this city since" (month and year) or "born and raised here". | Must | R1 |
| AUTH-04 | Delete account in the app, plus a web link | Personal data deleted and content anonymised within the published deadline. Both app stores require this. | Must | R1 |
| AUTH-05 | Notification preferences | Categories I can help with, radius, quiet hours, a daily cap. | Must | R1 |
| AUTH-06 | Sign in with an email code | 6-digit code by email, valid 10 minutes, 5 attempts. The same message whether or not the email has an account. The code field supports autofill and paste. | Must | R1 |
| AUTH-07 | Stay signed in safely; one person, one account | Short-lived access token plus a refresh token that changes on every use; reusing an old one signs out that device. Accounts with the same verified email are linked automatically. "Sign out everywhere" in settings. | Must | R1 |
| AUTH-08 | Verify a phone once | Asked at the first suggestion, vote or confirmation, never at sign-in. Code sent by WhatsApp; Indian (+91) numbers only at launch. One account per phone: a number already linked to another account is refused, with a way to contact support. Limits per phone, account and network address. The action they started completes after verifying. | Must | R1 |

### ASK: requests
| ID | Story | Key acceptance criteria | Pri | Rel |
|---|---|---|---|---|
| ASK-01 | Post a request | Title of 10-140 characters, optional details, suggested category, locality (defaults to mine), urgency (today, this week, whenever), optional photo and budget. Visible in the locality feed within 5 s. | Must | R1 |
| ASK-02 | See similar answered requests before posting | Matching requests nearby are shown while typing. Opening one doesn't lose the draft. | Should | R1 |
| ASK-03 | Edit, close and mark found | The asker picks the suggestion that worked, or "found it elsewhere". | Must | R1 |
| ASK-04 | Rate limits and content checks | 5 requests per hour per user. Profanity is blocked. Phone numbers and links are flagged for review. | Must | R1 |
| ASK-05 | Share a request to WhatsApp | A preview card plus a deep link that opens the request in the app or on the web. | Should | R1 |
| ASK-06 | Choose whether businesses may respond | A per-request switch, on by default. Businesses never see requests where it is off. | Must | R2 |

### ANSWER: suggestions
| ID | Story | Key acceptance criteria | Pri | Rel |
|---|---|---|---|---|
| ANS-01 | Suggest a place or give advice | Text plus an optional place (existing or newly added). One suggestion per place per request. Needs a verified phone (AUTH-08). | Must | R1 |
| ANS-02 | Say how you know | Required: "go regularly", "been once" or "a friend told me". Shown on the suggestion. | Must | R1 |
| ANS-03 | Disclose a connection | Choices: "I own or work there" or "family or friend runs it". Shown as a label. A connection found later that wasn't disclosed means a penalty and review. | Must | R1 |
| ANS-04 | Mark a suggestion helpful | Accounts with a verified phone only, once per suggestion. Weight per §9. | Must | R1 |
| ANS-05 | Accept, then confirm the outcome | The asker accepts a suggestion, then gets "Did it work?" after 1, 4 or 7 days depending on urgency. Answers: yes, partly, no, still looking. An outcome from an account without a verified phone is saved, but only counts toward ranking once the phone is verified, and the person is invited to verify. | Must | R1 |
| ANS-06 | "Worked for me too" on a place | Needs a verified phone. One confirmation per user per place. Confirmations fade over time (§9). | Should | R1 |
| ANS-07 | Ask a clarifying question on a request | Threaded one level deep. | Could | R1 |

### PLACE: community directory
| ID | Story | Key acceptance criteria | Pri | Rel |
|---|---|---|---|---|
| PLACE-01 | Add a place that isn't listed | Name, category, pin (drag the pin, use my location, or type an address), optional phone, photo and hours. | Must | R1 |
| PLACE-02 | Place page | Confirmation count, quotes from suggestions, requests it solved, info with a "last checked" date, report. | Must | R1 |
| PLACE-03 | Catch duplicates when adding | A place with a similar name within 100 m is offered for merging before a new one is created. | Must | R1 |
| PLACE-04 | Suggest an edit | Closed, moved, phone changed. Applied after 2 matching reports or a moderator's approval. | Should | R1 |
| PLACE-05 | Business claims its place | Verified by a WhatsApp code or a call to the listed number, or by documents. Moves to VEND. | Must | R2 |

### FEED: feed and discovery
| ID | Story | Key acceptance criteria | Pri | Rel |
|---|---|---|---|---|
| FEED-01 | "Can you help?" feed | Open requests near me in categories I know. Unanswered ones are pushed up. | Must | R1 |
| FEED-02 | My activity | My requests, my suggestions, notifications. | Must | R1 |
| FEED-03 | Search | Keyword plus category plus distance, across requests and places. Typos tolerated. | Must | R1 |
| FEED-04 | Browse a category near me | For example "Tailors near Baner", sorted by confirmations, then distance. | Should | R1 |
| FEED-05 | Sponsored cards in feed | At most 1 in 8 items, always labelled "Sponsored", targeted by locality and category. | Must | R2 |

### NOTIF: notifications
| ID | Story | Key acceptance criteria | Pri | Rel |
|---|---|---|---|---|
| NOTIF-01 | Tell nearby helpers about new requests | Opted-in helpers whose categories match, within their radius, under their daily cap. If there's no answer after 1 h, widen the radius. | Must | R1 |
| NOTIF-02 | Tell the asker about new suggestions; tell helpers when accepted or confirmed | Push, plus an in-app list. | Must | R1 |
| NOTIF-03 | Outcome prompt | See ANS-05. | Must | R1 |
| NOTIF-04 | Daily digest of unanswered requests to top local helpers | Sent once a day, only when it has content. | Should | R1 |
| NOTIF-05 | Receive push notifications on Android, iOS and the web | Android through FCM, iOS through APNs directly, the web through standard Web Push (ADR-0009). Tokens that stop working are removed. | Must | R1 |

### REP: reputation and trust
| ID | Story | Key acceptance criteria | Pri | Rel |
|---|---|---|---|---|
| REP-01 | Local reputation per city | Built from reputation events (§9). Shown on the profile. | Must | R1 |
| REP-02 | Trust line on every suggestion | Distance band, years in the city, how they know, number of confirmed suggestions. | Must | R1 |
| REP-03 | Local guide levels and badges | Earned per city. | Should | R3 |
| REP-04 | Vote weighting and catching collusion | v1: new or unverified accounts weigh nothing; accounts linked to a vendor weigh nothing. v2: detect voting rings. | Must | R1 / R3 |

### MOD: moderation and safety
| ID | Story | Key acceptance criteria | Pri | Rel |
|---|---|---|---|---|
| MOD-01 | Report and block | Reachable in 2 taps or fewer from any content. A blocked user's content is hidden from the blocker. | Must | R1 |
| MOD-02 | Moderation queue | Review, remove, restore, warn, suspend. Every action logged. | Must | R1 |
| MOD-03 | Automatic checks | Spam, profanity and personal-data detection in R1. An AI-assisted review queue in R3. | Must | R1 / R3 |
| MOD-04 | Grievance officer and complaint tracking | Published contact; complaints tracked against the legal deadlines. | Must | Before public launch |
| MOD-05 | Community guidelines and terms | Accepted at sign-up; linked from the report flow. | Must | R1 |

### VEND: business onboarding (web portal)
| ID | Story | Key acceptance criteria | Pri | Rel |
|---|---|---|---|---|
| VEND-01 | Business sign-up | Phone verified. Business proof (GSTIN, Udyam, shop licence or ID) goes to a verification queue. | Must | R2 |
| VEND-02 | Claim an existing community place | See PLACE-05. Community suggestions and confirmations stay; the business can't remove them, only reply or report. | Must | R2 |
| VEND-03 | Business profile | Photos, hours, services, price range. Only editable on a paid plan. | Must | R2 |
| VEND-04 | Verified business badge | Shown after verification. Revoked if verification is withdrawn. | Must | R2 |

### BILL: monetisation
| ID | Story | Key acceptance criteria | Pri | Rel |
|---|---|---|---|---|
| BILL-01 | Plans and subscriptions | Razorpay, monthly or quarterly, GST invoice by email and in the portal. | Must | R2 |
| BILL-02 | Credits wallet | Buy credit packs. A ledger that is only ever appended to. Low-balance alert. | Must | R2 |
| BILL-03 | Respond to a matching request (a "lead") | Costs credits by category. One response per business per request. Shown under "From businesses". Credits refunded if the request is removed as spam within 24 h. | Must | R2 |
| BILL-04 | Sponsored post | Offer card, target localities and categories, dates, daily budget, review before it goes live, always labelled. | Must | R2 |
| BILL-05 | Demand insights for businesses that haven't paid | "38 people within 2 km asked for a tailor this month." The main lever for converting businesses. | Should | R2 |
| BILL-06 | Business analytics | Impressions, profile views, call and directions taps, leads answered. | Should | R2 |
| BILL-07 | Refunds and disputes | Admin tools; every adjustment logged. | Must | R2 |

### GROW: growth
| ID | Story | Pri | Rel |
|---|---|---|---|
| GROW-01 | Public pages for answered requests and places that search engines can index (no personal data shown) | Must | R3 |
| GROW-02 | Ambassador programme: invited local helpers with perks | Should | R3 |
| GROW-03 | Invite neighbours (referral) | Should | R3 |
| GROW-04 | Partner starter packs: company HR relocation teams, PG and co-living operators, colleges | Could | R3 |
| GROW-05 | Hindi plus one regional language | Should | R3 |

### ADMIN: administration
| ID | Story | Pri | Rel |
|---|---|---|---|
| ADMIN-01 | Manage cities, localities and categories; launch switches per city | Must | R1 |
| ADMIN-02 | Metrics dashboard for the north-star and input metrics | Should | R1 |

## 9. Ranking and reputation (v1; tune with real data)

- **Vote weight:** 0 if the account is under 7 days old, its phone is unverified, or it is linked to the vendor or place being voted on. Otherwise min(1 + log10(1 + local reputation), 3).
- **Suggestion score:** 5 x outcome "worked" + 3 x accepted + 2 x confirmations from others + sum of vote weights + 0.5 x log10(1 + the suggester's local reputation) - 4 x reports upheld against it. Ties go to the newer suggestion.
- **Place rank in category browse:** confirmations from different people, each faded with a 180-day half-life and discounted when the confirmers are connected to each other; then distance.
- **Local reputation events:** suggestion accepted +15; outcome "worked" +25; weighted upvote +2; someone confirms your recommended place +10; report upheld against you -50; undisclosed business connection -100 plus review.
- **Paid content never enters these formulas.**

## 10. Monetisation (Proposed; validate in R0 business interviews)

Users never pay. Businesses pay for everything they publish.

| Product | What the business gets | Indicative price (INR, before GST) |
|---|---|---|
| Verified listing | Claim and manage the place, verified badge, edit photos, hours and offers, demand insights | 299-499 / month |
| Lead responses | Respond to a matching request | Credits: 1 credit = 10; 2-10 credits per response depending on category value |
| Sponsored post | Offer card in a locality feed or category page | 49-199 per locality per day, or per 1,000 impressions |
| Growth bundle | Listing + 40 credits + 2 sponsored days a week | 1,499 / month |

Rules:
- Paying never changes community ranking, confirmations or reputation.
- A business can't delete community content about itself. It can reply publicly (from R3) or report false information for review.
- **Proposed:** sell plans and credits only on the web portal. The mobile app shows the business dashboard but has no purchase flow. Apple and Google can require their own billing for digital purchases made inside an app, and Apple has applied this to boosted posts in the past. Check the stores' current rules before R2.

## 11. Non-functional requirements

- **Performance:** 95% of API reads under 300 ms. Feed content visible within 2.5 s on a mid-range Android phone over 4G.
- **Availability:** 99.5% in R1, 99.9% from public launch. Daily backups plus point-in-time recovery, with a restore drill before launch.
- **Security:** OWASP ASVS level 2 as the target. Rate limits everywhere. Phone numbers encrypted at rest. Sign-in and phone codes stored only as hashes. Refresh tokens kept in the device's secure storage on mobile and in an httpOnly cookie on the web. Every admin action audited. Payment webhooks verified and safe to process twice.
- **Privacy:** people are shown at locality level only, never their exact location. GPS data is stripped from uploaded photos. Collect only the data needed.
- **Accessibility:** WCAG 2.2 AA.
- **Localisation:** English in R1, with every string kept outside the code from day one. Hindi plus one regional language in R3.
- **Devices:** the minimum Android and iOS versions supported by the current Capacitor release, tuned for mid-range Android first. On the web, the last 2 versions of the major browsers.

## 12. Compliance and platform policy (flags, not legal advice: confirm with a lawyer and a chartered accountant)

- **India DPDP Act 2023 and DPDP Rules:** consent notice, purpose limitation, deletion on request, breach notification, a published grievance contact.
- **IT Rules 2021 (intermediary guidelines):** published rules, privacy policy and user agreement; a grievance officer; complaint and takedown deadlines. These matter for safe-harbour protection from what users post.
- **CCPA guidelines on dark patterns (2023):** they list "disguised advertisement" as a dark pattern, so sponsored labelling is a legal requirement as well as a trust one.
- **GST** on vendor fees, with compliant invoices. Razorpay KYC is needed before taking live payments.
- **App Store and Google Play:** apps with user-generated content need filtering, report, block and published contact details. Account deletion must be available inside the app. Sign in with Apple, or an equivalent, is required when other social logins are offered. Store billing rules apply to digital purchases (§10).

## 13. Riskiest assumptions and how to test them

| # | Assumption | Impact | Uncertainty | Cheapest test (Phase 0) |
|---|---|---|---|---|
| 1 | Newcomers will ask here instead of their WhatsApp groups | High | High | Run a manual "ask us" service on WhatsApp in one locality for 2 weeks, with answers routed by hand to recruited locals. Measure requests per week. |
| 2 | Locals will answer strangers for free | High | High | The same test with 30 recruited helpers. Measure the 24 h answer rate and quality. |
| 3 | 3-5 dense localities are enough to reach a 70% answer rate | High | Medium | Pick localities near IT parks, colleges and new housing. Measure during the test. |
| 4 | Small businesses will pay to respond and promote | High | High | 20 business interviews using real demand numbers from the test. Try to pre-sell 10 refundable plans. |
| 5 | Askers will answer "Did it work?" | Medium | Medium | Measure during the test and the beta. Adjust timing and wording. |
| 6 | People find the trust line more convincing than star ratings | Medium | Medium | Clickable prototype test with 8 newcomers. |
| 7 | People will verify a phone by WhatsApp before their first suggestion | Medium | Medium | Measure drop-off at the phone check in the beta (`phone_verification_started` vs `phone_verified`). Above 30%: rethink the wording or add SMS. |

## 14. Open questions

| # | Question | Who decides | Needed by |
|---|---|---|---|
| 1 | Launch city and its 3-5 localities. **Proposed:** a city where you have a network; localities with many newcomers. | Founder | End of W2 |
| 2 | Backend: Node (NestJS) or Java (Spring Boot)? **Proposed:** NestJS. See docs/architecture/ARCHITECTURE.md, ADR-001. | Founder and tech lead | Before W4 |
| 3 | Final brand name: check trademark, domain and app-store name availability | Founder | Before store accounts |
| 4 | Team and budget: who builds, and full-time or part-time? This sets the timeline. | Founder | W1 |
| 5 | Should helpers ever get cash rewards? **Proposed:** no in R1 and R2; recognition only, because money invites gaming. | Founder | R3 |
| 6 | Add SMS as a second way to verify a phone, for people without WhatsApp? **Proposed:** only if the beta shows real drop-off; SMS needs DLT registration. | Founder | End of beta |

## 15. Changelog

- 2026-12-13: v0.1 first draft from the founder's brief: community requests and suggestions, free for users, businesses pay to publish, web plus Android plus iOS, Angular front end, Java or Node back end.
- 2026-12-13: v0.2 login without Firebase (ADR-0006, ADR-0009). Sign in with Google, Apple or an email code. A phone is verified once, by WhatsApp, before suggesting, voting or confirming, instead of at every login. Posting a request no longer needs a phone. Added AUTH-06, AUTH-07, AUTH-08 and NOTIF-05; AUTH-02 changed.
