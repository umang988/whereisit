import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Loads `.env` from the workspace root if present. Real environment variables win. */
export function loadEnvFile(path = resolve(process.cwd(), '.env')): void {
  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}
