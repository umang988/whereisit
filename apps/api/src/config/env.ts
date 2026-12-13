import { z } from 'zod';

const postgresUrl = z
  .string()
  .min(1, 'DATABASE_URL is required')
  .refine((value) => /^postgres(ql)?:\/\//.test(value), 'DATABASE_URL must be a postgres:// URL');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /**
   * Not `PORT`: Nx loads `.env` into every task, and Angular's dev server takes
   * `PORT` over its own port, so the app and console would start on the API's port.
   */
  API_PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: postgresUrl,
  /** Use 1 with the no-Docker PGlite database: it has a single session underneath. */
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  /** Comma-separated browser origins allowed to call the API. */
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:4200,http://localhost:4300')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
});

export type Env = z.infer<typeof envSchema>;

/** Injection token for the validated environment. */
export const ENV = Symbol('ENV');

export function validateEnv(raw: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
