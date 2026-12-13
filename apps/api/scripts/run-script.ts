import { validateEnv, type Env } from '../src/config/env';
import { loadEnvFile } from '../src/config/load-env-file';

/** Shared wrapper for the db scripts: loads .env, validates it, reports failures with a non-zero exit. */
export function runScript(name: string, body: (env: Env) => Promise<void>): void {
  loadEnvFile();
  body(validateEnv(process.env)).then(
    () => console.log(`${name}: done`),
    (err: unknown) => {
      console.error(`${name} failed:`, err instanceof Error ? err.message : err);
      process.exitCode = 1;
    },
  );
}
