# 0005. ORM: Drizzle

Date: 2026-12-13   Status: Accepted (engineering call in build session S01; the founder can override)

## Context
The architecture left the choice between Prisma and Drizzle to a spike. Location columns (PostGIS geometry) are central to the data model.

## Decision
Drizzle ORM with drizzle-kit migrations. PostGIS columns use two small custom column types (`geoPoint` read and written as `{ lat, lng }`, `multiPolygon`) in `apps/api/src/db/schema/columns.ts`. Spatial queries use Drizzle's `sql` template.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Prisma | Polished tooling, popular | No geometry type: columns become `Unsupported`, so every read and write of a location needs raw SQL | Location is in most tables |
| TypeORM | Supports geometry | Weaker typing, decorator-heavy entities | Drizzle is closer to SQL and better typed |

## Consequences
- Migrations are plain SQL files in `apps/api/drizzle/`, reviewed like code.
- The same query code runs on node-postgres in production and on PGlite in tests.
- Generating a migration: edit the schema, run `npm run db:generate`, review the SQL.
