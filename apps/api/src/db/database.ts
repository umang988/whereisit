import { Logger } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;

/** The database or an open transaction. Methods that can join a caller's transaction take one. */
export type Executor = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

/** True for a Postgres unique-constraint violation, whether or not Drizzle wrapped it. */
export function isUniqueViolation(error: unknown): boolean {
  const code = (e: unknown) => (e as { code?: unknown } | null)?.code;
  return code(error) === '23505' || code((error as { cause?: unknown } | null)?.cause) === '23505';
}

/** Injection tokens for the Drizzle database and its connection pool. */
export const DB = Symbol('DB');
export const PG_POOL = Symbol('PG_POOL');

export function createPool(databaseUrl: string, poolMax: number): Pool {
  const pool = new Pool({ connectionString: databaseUrl, max: poolMax });
  // An idle client can error (e.g. the server restarts); log it instead of crashing.
  pool.on('error', (err) => Logger.error(`Postgres pool error: ${err.message}`, 'Database'));
  return pool;
}

export function createDb(pool: Pool): Database {
  return drizzle(pool, { schema });
}

export function connectDatabase(databaseUrl: string, poolMax: number) {
  const pool = createPool(databaseUrl, poolMax);
  return { db: createDb(pool), pool };
}
