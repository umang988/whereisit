import { resolve } from 'node:path';
import { connectDatabase } from '../src/db/database';
import { runMigrations } from '../src/db/migrate';
import { runScript } from './run-script';

// Run from the workspace root: npm run db:migrate
runScript('migrate', async (env) => {
  const { db, pool } = connectDatabase(env.DATABASE_URL, 1);
  try {
    await runMigrations(db, resolve(process.cwd(), 'apps/api/drizzle'));
  } finally {
    await pool.end();
  }
});
