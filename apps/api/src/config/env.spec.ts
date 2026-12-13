import { validateEnv } from './env';

const base = { DATABASE_URL: 'postgres://u:p@localhost:5432/db' };

describe('validateEnv', () => {
  it('applies defaults', () => {
    expect(validateEnv(base)).toEqual({
      NODE_ENV: 'development',
      API_PORT: 3000,
      DATABASE_URL: base.DATABASE_URL,
      DB_POOL_MAX: 10,
      CORS_ORIGINS: ['http://localhost:4200', 'http://localhost:4300'],
    });
  });

  it('parses numbers and the origin list', () => {
    const env = validateEnv({
      ...base,
      API_PORT: '8080',
      DB_POOL_MAX: '1',
      CORS_ORIGINS: 'https://whereisit.example, https://console.whereisit.example ,',
    });
    expect(env.API_PORT).toBe(8080);
    expect(env.DB_POOL_MAX).toBe(1);
    expect(env.CORS_ORIGINS).toEqual([
      'https://whereisit.example',
      'https://console.whereisit.example',
    ]);
  });

  it('fails clearly when the database URL is missing or wrong', () => {
    expect(() => validateEnv({})).toThrow('DATABASE_URL');
    expect(() => validateEnv({ DATABASE_URL: 'mysql://x' })).toThrow('postgres:// URL');
  });
});
