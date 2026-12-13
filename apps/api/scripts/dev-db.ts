import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Local Postgres + PostGIS without Docker, for development only.
 * PGlite (Postgres compiled to WebAssembly) served over the Postgres protocol,
 * with data kept in .data/pglite. Use DB_POOL_MAX=1 with it: PGlite has a single
 * session underneath. PostGIS support in PGlite is experimental; use Docker
 * (docker compose up db) or a real Postgres when you can.
 */
async function main() {
  const dataDir = resolve(process.cwd(), '.data/pglite');
  mkdirSync(dataDir, { recursive: true });
  const port = Number(process.env.DEV_DB_PORT ?? 5432);

  console.log('Starting PGlite with PostGIS (takes a few seconds)...');
  const db = await PGlite.create({ dataDir, extensions: { postgis } });
  const server = new PGLiteSocketServer({ db, host: '127.0.0.1', port, maxConnections: 10 });
  await server.start();
  console.log(`Local database ready: postgres://whereisit:whereisit@127.0.0.1:${port}/whereisit`);
  console.log('(PGlite ignores the user, password and database name.) Press Ctrl+C to stop.');

  const stop = async () => {
    await server.stop();
    await db.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err: unknown) => {
  console.error('Could not start the local database:', err);
  process.exit(1);
});
