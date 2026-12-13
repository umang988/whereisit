import { connectDatabase } from '../src/db/database';
import { seedDevData } from '../src/db/seed/seed';
import { runScript } from './run-script';

// Run from the workspace root: npm run db:seed
runScript('seed', async (env) => {
  if (env.NODE_ENV === 'production') {
    throw new Error('The development seed must not run in production.');
  }
  const { db, pool } = connectDatabase(env.DATABASE_URL, 1);
  try {
    await seedDevData(db);
  } finally {
    await pool.end();
  }
});
