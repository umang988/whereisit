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
/** 32 bytes, base64. Development and test only. */
export const DEV_FIELD_ENCRYPTION_KEY = Buffer.from(
  'dev-only-field-key-not-for-prod!',
  'utf8',
).toString('base64');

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

    /**
     * AES-256-GCM key for personal fields stored encrypted, such as phone
     * numbers: 32 bytes, base64. Keep it in the secrets manager; losing it
     * makes those fields unreadable (lookups use AUTH_HASH_SECRET instead).
     */
    FIELD_ENCRYPTION_KEY: z
      .string()
      .default(DEV_FIELD_ENCRYPTION_KEY)
      .refine(
        (value) => Buffer.from(value, 'base64').length === 32,
        'FIELD_ENCRYPTION_KEY must be 32 bytes, base64-encoded',
      ),

    /** `console` logs phone codes (development); `cloud-api` sends them through Meta's WhatsApp Cloud API. */
    WHATSAPP_TRANSPORT: z.enum(['console', 'cloud-api']).default('console'),
    /** The business phone number's ID in WhatsApp Manager (not the number itself). */
    WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
    /** A system user's access token with `whatsapp_business_messaging`. */
    WHATSAPP_ACCESS_TOKEN: z.string().default(''),
    /** The approved authentication template with a copy-code button. */
    WHATSAPP_TEMPLATE_NAME: z.string().default(''),
    WHATSAPP_TEMPLATE_LANGUAGE: z.string().min(2).default('en'),
    WHATSAPP_GRAPH_VERSION: z
      .string()
      .regex(/^v\d+\.\d+$/, 'WHATSAPP_GRAPH_VERSION looks like v23.0')
      .default('v23.0'),

    /**
     * Where uploaded images are kept. `local`: a folder, with uploads and
     * downloads served by the API itself (development without Docker). `s3`:
     * an S3-compatible bucket (AWS S3, Cloudflare R2, MinIO), uploaded to directly.
     */
    MEDIA_STORAGE: z.enum(['local', 's3']).default('local'),
    /** The folder for `local` storage, relative to where the API runs. */
    MEDIA_LOCAL_DIR: z.string().min(1).default('.data/media'),
    /**
     * For `s3`: the public address of processed images, such as a CDN in front of
     * the bucket. Only the `m/` prefix may be public: `uploads/` holds the raw
     * files, with their location data, until they are processed.
     */
    MEDIA_PUBLIC_BASE_URL: z.union([z.literal(''), z.url()]).default(''),
    S3_BUCKET: z.string().default(''),
    /** Only for services other than AWS, such as `https://<account>.r2.cloudflarestorage.com`. */
    S3_ENDPOINT: z.union([z.literal(''), z.url()]).default(''),
    /** `true` for MinIO, which serves buckets as paths rather than subdomains. */
    S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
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
    if (env.FIELD_ENCRYPTION_KEY === DEV_FIELD_ENCRYPTION_KEY) {
      problem('FIELD_ENCRYPTION_KEY', 'Set a real key in production');
    }
    if (env.WHATSAPP_TRANSPORT !== 'cloud-api') {
      problem('WHATSAPP_TRANSPORT', 'Production sends phone codes through the WhatsApp Cloud API');
    }
    if (env.MEDIA_STORAGE !== 's3') {
      problem('MEDIA_STORAGE', 'Production keeps images in S3-compatible storage');
    }
  })
  .superRefine((env, ctx) => {
    if (env.MEDIA_STORAGE !== 's3') return;
    for (const name of ['S3_BUCKET', 'MEDIA_PUBLIC_BASE_URL'] as const) {
      if (!env[name]) {
        ctx.addIssue({ code: 'custom', path: [name], message: `${name} is required for s3` });
      }
    }
  })
  .superRefine((env, ctx) => {
    if (env.WHATSAPP_TRANSPORT !== 'cloud-api') return;
    for (const name of [
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_TEMPLATE_NAME',
    ] as const) {
      if (!env[name]) {
        ctx.addIssue({ code: 'custom', path: [name], message: `${name} is required for cloud-api` });
      }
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
