import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { resolve } from 'node:path';
import type { TestProject } from 'vitest/node';
import { connectDatabase } from '../db/database';
import { runMigrations } from '../db/migrate';
import { seedDevData } from '../db/seed/seed';
import { findFreePort } from './free-port';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/**
 * Starts one embedded Postgres + PostGIS (PGlite) for the whole test run,
 * served over the Postgres protocol so tests use the same driver as production.
 * PostGIS takes several seconds to load, so it happens once, not per file.
 * Test files run one at a time (see vitest.config.mts): PGlite has a single
 * session underneath, so concurrent transactions would interleave.
 */
export default async function setup(project: TestProject) {
  const pglite = await PGlite.create({ extensions: { postgis } });
  const port = await findFreePort();
  const server = new PGLiteSocketServer({ db: pglite, host: '127.0.0.1', port, maxConnections: 4 });
  await server.start();

  const databaseUrl = `postgres://postgres:postgres@127.0.0.1:${port}/postgres`;
  const { db, pool } = connectDatabase(databaseUrl, 1);
  try {
    await runMigrations(db, resolve(import.meta.dirname, '../../drizzle'));
    await seedDevData(db);
  } finally {
    await pool.end();
  }

  project.provide('databaseUrl', databaseUrl);

  return async () => {
    await server.stop();
    await pglite.close();
  };
}
