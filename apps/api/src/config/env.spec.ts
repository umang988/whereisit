import {
  DEV_AUTH_HASH_SECRET,
  DEV_AUTH_TOKEN_SECRET,
  DEV_FIELD_ENCRYPTION_KEY,
  validateEnv,
} from './env';

const base = { DATABASE_URL: 'postgres://u:p@localhost:5432/db' };

describe('validateEnv', () => {
  it('applies defaults', () => {
    expect(validateEnv(base)).toEqual({
      NODE_ENV: 'development',
      API_PORT: 3000,
      DATABASE_URL: base.DATABASE_URL,
      DB_POOL_MAX: 10,
      CORS_ORIGINS: ['http://localhost:4200', 'http://localhost:4300'],
      TRUST_PROXY: 0,
      AUTH_TOKEN_SECRET: DEV_AUTH_TOKEN_SECRET,
      AUTH_HASH_SECRET: DEV_AUTH_HASH_SECRET,
      GOOGLE_CLIENT_IDS: [],
      APPLE_CLIENT_IDS: [],
      EMAIL_TRANSPORT: 'console',
      EMAIL_FROM: 'WhereIsIt <no-reply@localhost>',
      AWS_REGION: 'ap-south-1',
      FIELD_ENCRYPTION_KEY: DEV_FIELD_ENCRYPTION_KEY,
      WHATSAPP_TRANSPORT: 'console',
      WHATSAPP_PHONE_NUMBER_ID: '',
      WHATSAPP_ACCESS_TOKEN: '',
      WHATSAPP_TEMPLATE_NAME: '',
      WHATSAPP_TEMPLATE_LANGUAGE: 'en',
      WHATSAPP_GRAPH_VERSION: 'v23.0',
      MEDIA_STORAGE: 'local',
      MEDIA_LOCAL_DIR: '.data/media',
      MEDIA_PUBLIC_BASE_URL: '',
      S3_BUCKET: '',
      S3_ENDPOINT: '',
      S3_FORCE_PATH_STYLE: false,
    });
  });

  it('parses numbers and lists', () => {
    const env = validateEnv({
      ...base,
      API_PORT: '8080',
      DB_POOL_MAX: '1',
      CORS_ORIGINS: 'https://whereisit.example, https://console.whereisit.example ,',
      GOOGLE_CLIENT_IDS: 'web.apps.googleusercontent.com,android.apps.googleusercontent.com',
    });
    expect(env.API_PORT).toBe(8080);
    expect(env.DB_POOL_MAX).toBe(1);
    expect(env.CORS_ORIGINS).toEqual([
      'https://whereisit.example',
      'https://console.whereisit.example',
    ]);
    expect(env.GOOGLE_CLIENT_IDS).toHaveLength(2);
  });

  it('fails clearly when the database URL is missing or wrong', () => {
    expect(() => validateEnv({})).toThrow('DATABASE_URL');
    expect(() => validateEnv({ DATABASE_URL: 'mysql://x' })).toThrow('postgres:// URL');
  });

  it('refuses short secrets', () => {
    expect(() => validateEnv({ ...base, AUTH_TOKEN_SECRET: 'short' })).toThrow(
      'AUTH_TOKEN_SECRET must be at least 32 characters',
    );
  });

  it('needs a 32-byte encryption key', () => {
    const sixteenBytes = Buffer.alloc(16, 1).toString('base64');
    expect(() => validateEnv({ ...base, FIELD_ENCRYPTION_KEY: sixteenBytes })).toThrow(
      'FIELD_ENCRYPTION_KEY must be 32 bytes',
    );
  });

  it('needs the WhatsApp account details for the Cloud API', () => {
    expect(() => validateEnv({ ...base, WHATSAPP_TRANSPORT: 'cloud-api' })).toThrow(
      'WHATSAPP_ACCESS_TOKEN is required for cloud-api',
    );
  });

  it('needs a bucket and a public address for S3 storage', () => {
    expect(() => validateEnv({ ...base, MEDIA_STORAGE: 's3' })).toThrow('S3_BUCKET is required');
    expect(() => validateEnv({ ...base, MEDIA_STORAGE: 's3', S3_BUCKET: 'media' })).toThrow(
      'MEDIA_PUBLIC_BASE_URL is required',
    );
    const minio = validateEnv({
      ...base,
      MEDIA_STORAGE: 's3',
      S3_BUCKET: 'media',
      MEDIA_PUBLIC_BASE_URL: 'http://localhost:9000/media',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_FORCE_PATH_STYLE: 'true',
    });
    expect(minio.S3_FORCE_PATH_STYLE).toBe(true);
  });

  describe('in production', () => {
    const production = {
      ...base,
      NODE_ENV: 'production',
      AUTH_TOKEN_SECRET: 't'.repeat(40),
      AUTH_HASH_SECRET: 'h'.repeat(40),
      EMAIL_TRANSPORT: 'ses',
      EMAIL_FROM: 'WhereIsIt <no-reply@whereisit.example>',
      FIELD_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      WHATSAPP_TRANSPORT: 'cloud-api',
      WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
      WHATSAPP_ACCESS_TOKEN: 'EAAG-test-token',
      WHATSAPP_TEMPLATE_NAME: 'phone_code',
      MEDIA_STORAGE: 's3',
      S3_BUCKET: 'whereisit-media',
      MEDIA_PUBLIC_BASE_URL: 'https://media.whereisit.example',
    };

    it('accepts a complete configuration', () => {
      expect(validateEnv(production).EMAIL_TRANSPORT).toBe('ses');
    });

    it.each([
      ['AUTH_TOKEN_SECRET', { AUTH_TOKEN_SECRET: undefined }],
      ['AUTH_HASH_SECRET', { AUTH_HASH_SECRET: undefined }],
      ['AUTH_HASH_SECRET', { AUTH_HASH_SECRET: 't'.repeat(40) }],
      ['EMAIL_TRANSPORT', { EMAIL_TRANSPORT: 'console' }],
      ['EMAIL_FROM', { EMAIL_FROM: undefined }],
      ['FIELD_ENCRYPTION_KEY', { FIELD_ENCRYPTION_KEY: undefined }],
      ['WHATSAPP_TRANSPORT', { WHATSAPP_TRANSPORT: 'console' }],
      ['WHATSAPP_TEMPLATE_NAME', { WHATSAPP_TEMPLATE_NAME: undefined }],
      ['MEDIA_STORAGE', { MEDIA_STORAGE: 'local' }],
    ])('refuses a missing or development %s', (name, override) => {
      expect(() => validateEnv({ ...production, ...override })).toThrow(name);
    });
  });
});
