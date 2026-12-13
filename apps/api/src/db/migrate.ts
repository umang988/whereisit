import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Database } from './database';

/** Applies pending SQL migrations from `migrationsFolder` (apps/api/drizzle in this repo). */
export async function runMigrations(db: Database, migrationsFolder: string): Promise<void> {
  await migrate(db, { migrationsFolder });
}
