---
name: product-planning
description: Turn a product idea, feature request or vague problem into a decision-ready product plan - problem framing, personas, jobs-to-be-done, riskiest assumptions, MVP scope, prioritised user stories with acceptance criteria, success metrics. Use this whenever the user describes a new product or feature, asks for a PRD, spec, requirements, MVP, user stories, acceptance criteria, prioritisation (RICE, MoSCoW), "what should we build first", or wants to change scope - even if they don't say "PRD". Also use before building any feature in this repo that is not already described in docs/product/PRD.md.
---

# Product planning

The job: produce the smallest plan that lets a team build the right thing, and make every assumption visible so it can be tested cheaply before it is built expensively. A good plan is mostly decisions and their reasons, not prose.

## Start from what already exists

Read `CLAUDE.md`, `docs/product/PRD.md` and `docs/pm/ROADMAP.md` first. The user has already made decisions there; re-asking them wastes their time and erodes trust. Extend the PRD rather than writing a parallel document. If a request conflicts with something recorded, say so and ask which wins.

## Process

1. **Frame the problem, not the solution.** Who has the pain, in what situation, how they cope today, and what it costs them. One paragraph. If you cannot write it from what you know, ask the one question that would let you.
2. **Personas (2-4).** Goal, context, the moment they would open the product, and what they fear. For any community or marketplace product, include the adversary persona (spammer, fake reviewer, vendor posing as a user). Designing for them up front is far cheaper than retrofitting moderation.
3. **Jobs-to-be-done.** "When <situation>, I want to <motivation>, so I can <outcome>." These anchor every story; a feature without a job is a candidate for cutting.
4. **Riskiest assumptions.** List them, rate impact x uncertainty, and for the top ones give the cheapest test (5 user interviews, a landing page, a concierge/manual version, a clickable prototype, a single-locality pilot). Building is the most expensive way to learn.
5. **Scope.** MoSCoW for a release. Use RICE (Reach x Impact x Confidence / Effort) when ranking more than ~10 items. Always write explicit non-goals - they prevent scope creep more than goals do.
6. **User stories with acceptance criteria.** Given/When/Then. Cover the happy path plus empty, error, offline, slow network, abuse and permission-denied cases, because those are what break in production.
7. **Success metrics.** One north-star metric, 3-5 input metrics that drive it, and guardrails (what must not get worse - e.g. spam rate, trust complaints). Each with a target and the analytics event that measures it.
8. **Write it down** in `docs/product/PRD.md` using `references/prd-template.md`. Add a dated line to the changelog at the bottom for every material change.

## Rules that keep plans honest

- Separate what the user said or data shows from what you are proposing. Prefix your own calls with **Proposed:** so the user can see and veto them.
- Every feature traces to a persona job and a metric.
- Prefer the smallest version that tests the assumption: manual-first, one city, one category, invite-only.
- For marketplaces and communities, always address: cold start (how both sides get enough liquidity in one place), trust and safety, and whether the monetisation model gives anyone an incentive to corrupt trust (e.g. paying to outrank genuine recommendations).
- Story IDs are stable once written: `<EPIC>-<NN>` such as `ASK-03`. Never renumber; mark dropped stories as `Dropped` with a reason so history stays readable.
- Note legal, privacy and app-store policy implications when a feature touches payments, user-generated content, location, minors or personal data. Flag them; don't pretend to give legal advice.

## Story format

```
### ASK-03 Post a request with location
As a newcomer, I want to post what I need with my locality,
so that people nearby can suggest where to get it.

Acceptance criteria
- Given I am signed in, when I submit a title (10-140 chars) and category, then the request is visible in my locality feed within 5 s.
- Given location permission is denied, when I post, then I can pick a locality manually.
- Given I posted 5 requests in the last hour, when I try again, then I see the rate-limit message and nothing is posted.
Priority: Must | Estimate: 3 pts | Metric: requests_posted, time_to_first_answer
```

## Before you hand the plan over

Check it as a sceptical engineer would: could they build each Must story without coming back with questions? Is every non-goal stated? Is there a metric that would tell you the release failed? Are the riskiest assumptions tested before the most expensive work? Fix gaps, then summarise the decisions you made on the user's behalf so they can review those first.
