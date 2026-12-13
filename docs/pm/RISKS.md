# WhereIsIt - Risk register

Last reviewed: 2026-12-13. Review every sprint.

| ID | Risk | Likelihood | Impact | Owner | Mitigation | Act when | Status |
|---|---|---|---|---|---|---|---|
| R1 | **Cold start**: requests go unanswered, so askers leave and helpers never arrive | High | High | Founder | One city with 3-5 dense localities; recruit 30+ helpers per locality before beta; team members answer as themselves, clearly identified; widen the radius after 1 h; WhatsApp sharing pulls in answerers; daily digest to top helpers | Fewer than 50% of requests answered within 24 h for 2 weeks running | Open |
| R2 | **Shills and fake recommendations** from businesses | High | High | Tech lead | Hard wall between paid and community content; connection disclosure; linking accounts to businesses; ranking driven by outcomes; new accounts' votes count for nothing; a phone verified once (one account per phone) before suggesting, voting or confirming | More than 5% of suggestions flagged | Open |
| R3 | **App store rejection** (user-generated content rules, in-app purchase, Apple sign-in, account deletion) | Medium | High | Tech lead | Checklist in the ui-ux-design skill; first TestFlight build in S4; vendor purchases on the web only | Any rejection | Open |
| R4 | **Businesses won't pay**, or pay and see no return, then churn | Medium | High | Founder | Pre-sell in Phase 0; demand insights; pay-per-lead ties cost to value; credits refunded for spam leads | Fewer than 10 paying businesses 4 weeks into R2 | Open |
| R5 | **Moderation load and legal exposure** (defamation, IT Rules compliance) | Medium | Medium | Founder | Community guidelines; grievance process; automatic checks; admin tools in R1; legal review before beta | Report backlog older than 24 h | Open |
| R6 | **Safety incidents** (scam services, harassment, risks to women's safety) | Medium | High | Founder | No exact user locations; report and block; verified business badges; safety tips on service categories; no direct messages between users in R1 | Any serious incident | Open |
| R7 | **Third-party costs spike** (WhatsApp phone codes, email, maps) | Medium | Medium | Tech lead | Budget alerts; MapLibre; caching; tight limits on sign-in and phone codes; +91 numbers only at launch | Monthly cost 30% or more over forecast | Open |
| R8 | **Scope creep** on a small team | High | Medium | Founder | Non-goals in the PRD; ADRs; re-plan openly | Velocity below 80% of plan for 2 sprints | Open |
| R9 | **iOS builds need macOS** but the team works on Windows | High | Medium | Tech lead | Buy a Mac mini or set up a cloud macOS runner by W4 | Not resolved by W4 | Open |
| R10 | **Payment and tax compliance** (GST, invoices, refunds) | Medium | Medium | Founder | Engage a chartered accountant in Phase 0; use Razorpay invoices; nightly reconciliation | Any mismatch at reconciliation | Open |
| R11 | **Data protection obligations** (DPDP) | Medium | Medium | Founder | Privacy by design; consent; deletion pipeline; agreements with data processors | Before beta | Open |
| R12 | **People drop out at the phone check**, or don't use WhatsApp | Medium | Medium | Founder | Ask only at the first suggestion, vote or confirmation, never at sign-in; explain why in one line; add SMS as a second channel if needed (needs DLT registration) | More than 30% drop-off at the phone check during beta | Open |
