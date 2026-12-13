import { inject } from 'vitest';
import { connectDatabase } from '../db/database';

/** A connection to the shared test database started in global-setup.ts. */
export function connectTestDatabase() {
  return connectDatabase(inject('databaseUrl'), 1);
}
