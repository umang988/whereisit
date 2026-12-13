import { defineConfig } from 'drizzle-kit';

// Run from the workspace root: npx nx run api:db-generate
export default defineConfig({
  dialect: 'postgresql',
  schema: './apps/api/src/db/schema/index.ts',
  out: './apps/api/drizzle',
  // PostGIS owns these; keep them out of introspection and diffs.
  extensionsFilters: ['postgis'],
});
