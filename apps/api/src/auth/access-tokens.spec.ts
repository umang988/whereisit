import { SignJWT } from 'jose';
import { validateEnv } from '../config/env';
import { ACCESS_TOKEN_TTL_SECONDS, AccessTokens } from './access-tokens';

const env = validateEnv({ DATABASE_URL: 'postgres://u:p@localhost/db' });
const user = { id: '0193b0c0-0000-7000-8000-000000000001', roles: ['user' as const] };

describe('AccessTokens', () => {
  const tokens = new AccessTokens(env);

  it('issues a token that verifies to the same user for 15 minutes', async () => {
    const now = new Date('2026-12-13T10:00:00Z');
    const { token, expiresAt } = await tokens.issue(user, now);
    expect(expiresAt).toEqual(new Date('2026-12-13T10:15:00Z'));
    await expect(tokens.verify(token, now)).resolves.toEqual(user);
    await expect(
      tokens.verify(token, new Date(now.getTime() + (ACCESS_TOKEN_TTL_SECONDS - 1) * 1000)),
    ).resolves.toEqual(user);
    await expect(tokens.verify(token, expiresAt)).resolves.toBeNull();
  });

  it('refuses a token signed with another secret', async () => {
    const other = new AccessTokens({ ...env, AUTH_TOKEN_SECRET: 'x'.repeat(40) });
    const { token } = await other.issue(user);
    await expect(tokens.verify(token)).resolves.toBeNull();
  });

  it('refuses a token with an edited payload', async () => {
    const { token } = await tokens.issue(user);
    const [header, , signature] = token.split('.');
    const payload = Buffer.from(
      JSON.stringify({ sub: user.id, roles: ['admin'], exp: 9_999_999_999 }),
    ).toString('base64url');
    await expect(tokens.verify(`${header}.${payload}.${signature}`)).resolves.toBeNull();
  });

  it('refuses unknown roles, even when correctly signed', async () => {
    const token = await new SignJWT({ roles: ['superuser'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuer('whereisit-api')
      .setAudience('whereisit')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(env.AUTH_TOKEN_SECRET));
    await expect(tokens.verify(token)).resolves.toBeNull();
  });

  it('refuses garbage', async () => {
    await expect(tokens.verify('nope')).resolves.toBeNull();
  });
});
