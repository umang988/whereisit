import { createLocalJWKSet, exportJWK, generateKeyPair, type JWTPayload, SignJWT } from 'jose';
import { createHash } from 'node:crypto';
import type { IdTokenKeys } from '../auth/id-tokens';

export const GOOGLE_CLIENT_ID = 'test-web.apps.googleusercontent.com';
export const APPLE_CLIENT_ID = 'com.whereisit.app';

/**
 * Stands in for Google and Apple: signs ID tokens with a local key pair and
 * serves the matching key set, so tests check real signatures offline.
 */
export async function fakeIdentityProviders() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };
  const keySet = createLocalJWKSet({ keys: [jwk] });
  const keys: IdTokenKeys = { google: keySet, apple: keySet };

  const sign = (
    claims: JWTPayload,
    issuer: string,
    audience: string,
    expiresIn: string | number = '10m',
  ) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expiresIn)
      .sign(privateKey);

  return {
    keys,
    /** A Google ID token. Override any claim, or set `aud`/`iss` to test rejections. */
    googleToken(
      claims: JWTPayload & { email?: string; email_verified?: boolean; name?: string },
      options: { issuer?: string; audience?: string; expiresIn?: string | number } = {},
    ) {
      return sign(
        claims,
        options.issuer ?? 'https://accounts.google.com',
        options.audience ?? GOOGLE_CLIENT_ID,
        options.expiresIn,
      );
    },
    /** An Apple identity token carrying the SHA-256 of `nonce`, as the app passes it to Apple. */
    appleToken(
      claims: JWTPayload & { email?: string; email_verified?: boolean | string },
      nonce: string,
      options: { audience?: string } = {},
    ) {
      const hashed = createHash('sha256').update(nonce).digest('hex');
      return sign(
        { ...claims, nonce: hashed },
        'https://appleid.apple.com',
        options.audience ?? APPLE_CLIENT_ID,
      );
    },
  };
}

export type FakeIdentityProviders = Awaited<ReturnType<typeof fakeIdentityProviders>>;
