---
name: project-management
description: Plan and run software delivery - roadmap, milestones, epics, stories and tasks, estimates, sprint plans, dependencies and critical path, risk register, status reports, architecture decision records (ADRs), and GitHub issues/milestones. Use this whenever the user asks for a roadmap, timeline, plan, sprint or iteration, backlog, task breakdown, estimate, "how long will this take", "what's next", progress or status update, risk review, or wants a PRD or spec turned into tickets - and whenever finishing a piece of work in this repo, to keep the backlog status current.
---

# Project management

The job: keep a small team building the most valuable, riskiest things first, with a plan that is honest about capacity and is updated when reality changes. A plan nobody updates is worse than none, because people trust it.

## Source-of-truth files

| File | Holds |
|---|---|
| `docs/pm/ROADMAP.md` | Phases, milestones, exit criteria, timeline, team/capacity assumptions |
| `docs/pm/BACKLOG.md` | Epics and stories with ID, priority, estimate, status, owner |
| `docs/pm/RISKS.md` | Risk register |
| `docs/adr/NNNN-<slug>.md` | One architecture decision per file (`references/templates.md`) |

Read them before planning. Story IDs come from `docs/product/PRD.md`; reuse them rather than inventing parallel IDs, so a story can be traced from requirement to code to release.

## Breaking work down

- **Milestone** - a demoable outcome a user could notice ("A newcomer in one city can ask and get an answer"), with exit criteria.
- **Epic** - a user capability (ASK, ANSWER, VENDOR-BILLING).
- **Story** - a vertical slice through UI, API, data and tests that delivers value alone, sized to finish in 3 days or less. Horizontal slices ("build all the tables") hide risk until the end.
- **Task** - 1 day or less, roughly one pull request.

If a story can't be split under 3 days, there is usually an unknown inside it: carve out a time-boxed spike (1-2 days, output is a decision or an ADR, not production code).

## Estimating

- Epics: T-shirt sizes S / M / L / XL = about 1 / 2 / 4 / 8 developer-weeks.
- Stories: Fibonacci points (1, 2, 3, 5, 8); anything 8+ gets split.
- Turn estimates into dates only through stated capacity: team size x focus factor (use 0.6-0.7 for a small team that also handles support and meetings) x sprint length. Add 20-30% buffer and say so. Dates without a stated capacity assumption read as promises.
- When scope grows, re-plan out loud: show what moves out or how far the date moves. Quietly absorbing scope is how projects slip without anyone deciding to let them.

## Sequencing

Order by: dependencies first, then risk (unknowns and integrations early - payments, maps, push notifications, app-store review), then value. Name the critical path explicitly. External lead times (app-store developer accounts, payment-gateway KYC, SMS sender registration, domain/SSL) start in week 1 because they block launch, not code.

## Definitions

- **Ready**: acceptance criteria written, designs or wireframes linked, dependencies resolved, estimated.
- **Done**: merged, tests pass in CI, acceptance criteria verified, accessibility checked, analytics events firing, docs/backlog updated, deployed to staging.

## Rituals (lightweight, 2-week sprints)

Sprint plan, mid-sprint check, demo, retro. Templates for the sprint plan, status report, risk register and ADR are in `references/templates.md` - use them so reports look the same week to week and are easy to compare.

## Keeping it current

When you finish work in this repo, update the story status in `docs/pm/BACKLOG.md` in the same change. When a decision is made in conversation (stack, vendor, pricing), record it as an ADR or a dated changelog line - decisions living only in chat get re-litigated.

## GitHub and other trackers

If the repo has a GitHub remote and `gh` is authenticated, offer to create milestones, labels (`epic:*`, `type:story|bug|spike`, `priority:*`) and issues from `BACKLOG.md`. Creating issues is visible to others, so show the list and get a yes before creating anything. For Jira, Linear, Asana or monday.com, those connectors need to be authorised by the user first.
