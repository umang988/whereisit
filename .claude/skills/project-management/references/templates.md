# Project management templates

## Sprint plan

```
# Sprint <N> - <start date> to <end date>
Goal: <one sentence a user would care about>
Capacity: <people> x <days> x <focus factor> = <points or dev-days>
Committed: | ID | Story | Pts | Owner |
Stretch:   | ID | Story | Pts |
Risks / dependencies this sprint:
Demo plan: what we will show, on which device
```

## Weekly status report

```
# Status - week of <date>      Overall: Green | Amber | Red
Milestone: <name> - <% done> - forecast <date> (was <date>)
Done this week:
Next week:
Blocked / needs a decision (who, by when):
Metrics: <north-star and inputs, if live>
Risks that changed:
```
Amber = at risk but recoverable inside the milestone; Red = date or scope must change, decision needed.

## Risk register (docs/pm/RISKS.md)

| ID | Risk | Likelihood (L/M/H) | Impact (L/M/H) | Owner | Mitigation | Trigger to act | Status |
|---|---|---|---|---|---|---|---|

## Architecture decision record (docs/adr/NNNN-slug.md)

```
# NNNN. <Decision title>
Date: YYYY-MM-DD   Status: Proposed | Accepted | Superseded by NNNN

## Context
What forces are at play, what problem we're solving, constraints.

## Decision
What we chose, stated plainly.

## Alternatives considered
| Option | Pros | Cons | Why not |

## Consequences
What gets easier, what gets harder, what we must now do, when to revisit.
```

## Backlog table (docs/pm/BACKLOG.md)

| ID | Story | Epic | Priority | Pts | Status | Release |
|---|---|---|---|---|---|---|
Status values: Idea, Ready, In progress, In review, Done, Dropped (with reason).
