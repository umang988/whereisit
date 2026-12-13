import { DEV_AUTH_HASH_SECRET, DEV_AUTH_TOKEN_SECRET, validateEnv } from './env';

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

  describe('in production', () => {
    const production = {
      ...base,
      NODE_ENV: 'production',
      AUTH_TOKEN_SECRET: 't'.repeat(40),
      AUTH_HASH_SECRET: 'h'.repeat(40),
      EMAIL_TRANSPORT: 'ses',
      EMAIL_FROM: 'WhereIsIt <no-reply@whereisit.example>',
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
    ])('refuses a missing or development %s', (name, override) => {
      expect(() => validateEnv({ ...production, ...override })).toThrow(name);
    });
  });
});
