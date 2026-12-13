# 0003. Repository: Nx monorepo, classic layout

Date: 2026-12-13   Status: Accepted (founder approved building on the proposed stack)

## Context
The app, console and API share types and validation. Nx 24's default "workspaces" layout is not supported by its Angular generators.

## Decision
One Nx 24 workspace using the classic layout: a `project.json` per project and TypeScript path aliases in `tsconfig.base.json` (for example `@whereisit/shared-models`). Vitest for every project. `npm run verify` runs lint, typecheck, test and build everywhere, the same as CI.

## Consequences
- Nx generators for Angular and NestJS work as documented.
- Shared code is imported by alias, not published as packages.
