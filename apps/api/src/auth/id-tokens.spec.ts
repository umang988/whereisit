import { HttpException } from '@nestjs/common';
import { errors, type JWTVerifyGetKey } from 'jose';
import { validateEnv } from '../config/env';
import {
  APPLE_CLIENT_ID,
  fakeIdentityProviders,
  type FakeIdentityProviders,
  GOOGLE_CLIENT_ID,
} from '../test/fake-identity-providers';
import { authErrorCode } from './auth-errors';
import { IdTokenVerifier } from './id-tokens';

const env = validateEnv({
  DATABASE_URL: 'postgres://u:p@localhost/db',
  GOOGLE_CLIENT_IDS: `other.apps.googleusercontent.com,${GOOGLE_CLIENT_ID}`,
  APPLE_CLIENT_IDS: APPLE_CLIENT_ID,
});

async function rejectionCode(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpException);
  return authErrorCode(error);
}

describe('IdTokenVerifier', () => {
  let providers: FakeIdentityProviders;
  let verifier: IdTokenVerifier;

  beforeAll(async () => {
    providers = await fakeIdentityProviders();
    verifier = new IdTokenVerifier(env, providers.keys);
  });

  describe('Google', () => {
    it('accepts a valid token for any of our client IDs', async () => {
      const token = await providers.googleToken({
        sub: 'g-123',
        email: 'Asha@Gmail.com',
        email_verified: true,
        name: 'Asha Rao',
      });
      await expect(verifier.verifyGoogle(token)).resolves.toEqual({
        subject: 'g-123',
        email: 'asha@gmail.com',
        emailVerified: true,
        name: 'Asha Rao',
      });
    });

    it('accepts the issuer without https too', async () => {
      const token = await providers.googleToken({ sub: 'g-1' }, { issuer: 'accounts.google.com' });
      await expect(verifier.verifyGoogle(token)).resolves.toMatchObject({
        subject: 'g-1',
        email: null,
        emailVerified: false,
      });
    });

    it('treats an unverified email as unverified', async () => {
      const token = await providers.googleToken({
        sub: 'g-2',
        email: 'x@example.com',
        email_verified: false,
      });
      await expect(verifier.verifyGoogle(token)).resolves.toMatchObject({ emailVerified: false });
    });

    it.each([
      ['another app', { audience: 'someone-else.apps.googleusercontent.com' }],
      ['another issuer', { issuer: 'https://evil.example' }],
      ['an expired token', { expiresIn: Math.floor(Date.now() / 1000) - 60 }],
    ])('refuses a token for %s', async (_, options) => {
      const token = await providers.googleToken({ sub: 'g-3' }, options);
      expect(await rejectionCode(verifier.verifyGoogle(token))).toBe('id_token_invalid');
    });

    it('refuses a token signed by someone else', async () => {
      const impostor = await fakeIdentityProviders();
      const token = await impostor.googleToken({ sub: 'g-4' });
      expect(await rejectionCode(verifier.verifyGoogle(token))).toBe('id_token_invalid');
    });

    it('refuses garbage', async () => {
      expect(await rejectionCode(verifier.verifyGoogle('not.a.token-at-all'))).toBe(
        'id_token_invalid',
      );
    });

    it('says the option is off when no client ID is configured', async () => {
      const off = new IdTokenVerifier({ ...env, GOOGLE_CLIENT_IDS: [] }, providers.keys);
      expect(await rejectionCode(off.verifyGoogle('anything'))).toBe('provider_not_configured');
    });

    it("doesn't blame the token when Google's keys can't be fetched", async () => {
      const unreachable: JWTVerifyGetKey = () => {
        throw new errors.JWKSTimeout();
      };
      const broken = new IdTokenVerifier(env, { google: unreachable, apple: unreachable });
      const token = await providers.googleToken({ sub: 'g-5' });
      await expect(broken.verifyGoogle(token)).rejects.toBeInstanceOf(errors.JWKSTimeout);
    });
  });

  describe('Apple', () => {
    const nonce = 'a-random-nonce-from-the-app-0001';

    it('accepts a valid token with the matching nonce', async () => {
      const token = await providers.appleToken(
        { sub: 'apple-1', email: 'abc@privaterelay.appleid.com', email_verified: 'true' },
        nonce,
      );
      await expect(verifier.verifyApple(token, nonce)).resolves.toEqual({
        subject: 'apple-1',
        email: 'abc@privaterelay.appleid.com',
        emailVerified: true,
        name: null,
      });
    });

    it('refuses a token whose nonce does not match', async () => {
      const token = await providers.appleToken({ sub: 'apple-2' }, nonce);
      expect(await rejectionCode(verifier.verifyApple(token, 'a-different-nonce-0000000'))).toBe(
        'id_token_invalid',
      );
    });

    it('refuses a token for another app', async () => {
      const token = await providers.appleToken({ sub: 'apple-3' }, nonce, {
        audience: 'com.other.app',
      });
      expect(await rejectionCode(verifier.verifyApple(token, nonce))).toBe('id_token_invalid');
    });

    it('refuses a Google token', async () => {
      const token = await providers.googleToken(
        { sub: 'g-6', nonce },
        { audience: APPLE_CLIENT_ID },
      );
      expect(await rejectionCode(verifier.verifyApple(token, nonce))).toBe('id_token_invalid');
    });
  });
});
