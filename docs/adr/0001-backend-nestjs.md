# 0001. Backend: Node.js with NestJS

Date: 2026-12-13   Status: Accepted (confirmed by the founder)

## Context
The web client is Angular and the mobile apps share its code. The team is small. Java is not installed on the development machine; Node is.

## Decision
NestJS (TypeScript) on Node.js, as one modular monolith (`apps/api`), with a separate worker entry point added in session S08.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Spring Boot (Java) | Mature, strong typing, great tooling | Second language; no shared types with the client | One TypeScript codebase is faster for a small team |

## Consequences
- Request and response types and validation schemas are shared through `libs/shared/models`.
- NestJS's modules and dependency injection feel like Angular, so one team can work on both ends.
- NestJS 12 is ESM-only; the API currently compiles to CommonJS and relies on Node's `require()` of ES modules (Node 22.12+). Revisit if a dependency breaks that.
