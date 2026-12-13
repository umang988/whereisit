import { z } from 'zod';

const postgresUrl = z
  .string()
  .min(1, 'DATABASE_URL is required')
  .refine((value) => /^postgres(ql)?:\/\//.test(value), 'DATABASE_URL must be a postgres:// URL');

/** A comma-separated list, trimmed, without empty entries. */
const commaList = (fallback = '') =>
  z
    .string()
    .default(fallback)
    .transform((value) =>
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    );

/** Development and test only: production refuses these (see the check below). */
export const DEV_AUTH_TOKEN_SECRET = 'dev-only-auth-token-secret-not-for-production';
export const DEV_AUTH_HASH_SECRET = 'dev-only-auth-hash-secret-not-for-production';
const DEV_EMAIL_FROM = 'WhereIsIt <no-reply@localhost>';

const secret = (name: string, fallback: string) =>
  z.string().min(32, `${name} must be at least 32 characters`).default(fallback);

export const envSchema = z
  .object({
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
    CORS_ORIGINS: commaList('http://localhost:4200,http://localhost:4300'),
    /**
     * Number of proxies in front of the API (load balancer, CDN). Needed for the
     * client's network address, which rate limits use. 0 trusts none.
     */
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),

    /** Signs access tokens (HS256). Changing it signs every device out of its access token, not its session. */
    AUTH_TOKEN_SECRET: secret('AUTH_TOKEN_SECRET', DEV_AUTH_TOKEN_SECRET),
    /** Keys the hashes of codes, email addresses and phone numbers. Never change it once phones are stored. */
    AUTH_HASH_SECRET: secret('AUTH_HASH_SECRET', DEV_AUTH_HASH_SECRET),
    /** OAuth client IDs whose Google ID tokens we accept (web, Android, iOS). Empty turns Google sign-in off. */
    GOOGLE_CLIENT_IDS: commaList(),
    /** Apple audiences we accept: the iOS bundle ID and the web Services ID. Empty turns Apple sign-in off. */
    APPLE_CLIENT_IDS: commaList(),

    /** `console` logs emails (development); `ses` sends them through Amazon SES. */
    EMAIL_TRANSPORT: z.enum(['console', 'ses']).default('console'),
    EMAIL_FROM: z.string().min(3).default(DEV_EMAIL_FROM),
    /** SES region. Credentials come from the standard AWS chain (an IAM role in production). */
    AWS_REGION: z.string().min(1).default('ap-south-1'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    const problem = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (env.AUTH_TOKEN_SECRET === DEV_AUTH_TOKEN_SECRET) {
      problem('AUTH_TOKEN_SECRET', 'Set a real secret in production');
    }
    if (env.AUTH_HASH_SECRET === DEV_AUTH_HASH_SECRET) {
      problem('AUTH_HASH_SECRET', 'Set a real secret in production');
    }
    if (env.AUTH_TOKEN_SECRET === env.AUTH_HASH_SECRET) {
      problem('AUTH_HASH_SECRET', 'Use a different secret from AUTH_TOKEN_SECRET');
    }
    if (env.EMAIL_TRANSPORT !== 'ses') {
      problem('EMAIL_TRANSPORT', 'Production sends email through SES');
    }
    if (env.EMAIL_FROM === DEV_EMAIL_FROM) {
      problem('EMAIL_FROM', 'Set the sender address in production');
    }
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
