import { Inject, Injectable } from '@nestjs/common';
import { createRemoteJWKSet, errors, type JWTPayload, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { createHash } from 'node:crypto';
import { ENV, type Env } from '../config/env';
import { authError } from './auth-errors';

/** What a verified Google or Apple ID token tells us about the person. */
export interface ProviderIdentity {
  subject: string;
  /** Lower case, or null when the provider gave none. */
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

/** Public keys that sign Google and Apple ID tokens. Tests swap in local keys. */
export interface IdTokenKeys {
  google: JWTVerifyGetKey;
  apple: JWTVerifyGetKey;
}
export const ID_TOKEN_KEYS = Symbol('ID_TOKEN_KEYS');

/** Fetched on first use and cached; refetched when a token names an unknown key. */
export function remoteIdTokenKeys(): IdTokenKeys {
  return {
    google: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
    apple: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
  };
}

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const APPLE_ISSUER = 'https://appleid.apple.com';

/**
 * Checks ID tokens from Google and Apple ourselves (ADR-0006): signature,
 * issuer, audience (our client IDs), expiry and, for Apple, the nonce.
 */
@Injectable()
export class IdTokenVerifier {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(ID_TOKEN_KEYS) private readonly keys: IdTokenKeys,
  ) {}

  async verifyGoogle(idToken: string): Promise<ProviderIdentity> {
    if (this.env.GOOGLE_CLIENT_IDS.length === 0) throw authError('provider_not_configured');
    const payload = await this.check(
      idToken,
      this.keys.google,
      GOOGLE_ISSUERS,
      this.env.GOOGLE_CLIENT_IDS,
    );
    return toIdentity(payload);
  }

  /**
   * `nonce` is the raw value the app generated; it gave Apple the SHA-256 hex
   * of it, which Apple copied into the token.
   */
  async verifyApple(idToken: string, nonce: string): Promise<ProviderIdentity> {
    if (this.env.APPLE_CLIENT_IDS.length === 0) throw authError('provider_not_configured');
    const payload = await this.check(
      idToken,
      this.keys.apple,
      [APPLE_ISSUER],
      this.env.APPLE_CLIENT_IDS,
    );
    if (payload['nonce'] !== createHash('sha256').update(nonce).digest('hex')) {
      throw authError('id_token_invalid');
    }
    return toIdentity(payload);
  }

  private async check(
    idToken: string,
    keys: JWTVerifyGetKey,
    issuer: string[],
    audience: string[],
  ): Promise<JWTPayload & { sub: string }> {
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(idToken, keys, { issuer, audience, algorithms: ['RS256'] }));
    } catch (error) {
      // A bad token is the caller's problem; failing to fetch the keys is ours.
      if (error instanceof errors.JOSEError && !KEY_FETCH_FAILURES.has(error.code)) {
        throw authError('id_token_invalid');
      }
      throw error;
    }
    if (typeof payload.sub !== 'string' || payload.sub === '') throw authError('id_token_invalid');
    return payload as JWTPayload & { sub: string };
  }
}

/** jose error codes that mean the key set couldn't be loaded, not that the token is bad. */
const KEY_FETCH_FAILURES = new Set(['ERR_JWKS_TIMEOUT', 'ERR_JWKS_INVALID', 'ERR_JOSE_GENERIC']);

function toIdentity(payload: JWTPayload & { sub: string }): ProviderIdentity {
  const email = typeof payload['email'] === 'string' ? payload['email'].trim().toLowerCase() : null;
  // Apple sends "true" as a string in some tokens.
  const verified = payload['email_verified'] === true || payload['email_verified'] === 'true';
  const name = typeof payload['name'] === 'string' ? payload['name'].trim() || null : null;
  return {
    subject: payload.sub,
    email: email || null,
    emailVerified: Boolean(email) && verified,
    name,
  };
}
