import { Inject, Injectable } from '@nestjs/common';
import { USER_ROLES, type UserRole } from '@whereisit/shared-models';
import { jwtVerify, SignJWT } from 'jose';
import { ENV, type Env } from '../config/env';

/** Who is calling, from a verified access token. */
export interface AuthUser {
  id: string;
  roles: UserRole[];
}

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const ISSUER = 'whereisit-api';
const AUDIENCE = 'whereisit';

/**
 * Short-lived JWTs (HS256) that prove who is calling. Stateless: a revoked
 * session keeps its access token until it expires, at most 15 minutes.
 */
@Injectable()
export class AccessTokens {
  private readonly key: Uint8Array;

  constructor(@Inject(ENV) env: Env) {
    this.key = new TextEncoder().encode(env.AUTH_TOKEN_SECRET);
  }

  async issue(user: AuthUser, now = new Date()): Promise<{ token: string; expiresAt: Date }> {
    const issuedAt = Math.floor(now.getTime() / 1000);
    const expiresAt = new Date((issuedAt + ACCESS_TOKEN_TTL_SECONDS) * 1000);
    const token = await new SignJWT({ roles: user.roles })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.id)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + ACCESS_TOKEN_TTL_SECONDS)
      .sign(this.key);
    return { token, expiresAt };
  }

  /** The caller, or null when the token is malformed, forged or expired. */
  async verify(token: string, now = new Date()): Promise<AuthUser | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
        currentDate: now,
      });
      const roles = payload['roles'];
      if (
        typeof payload.sub !== 'string' ||
        !Array.isArray(roles) ||
        !roles.every((role) => (USER_ROLES as readonly unknown[]).includes(role))
      ) {
        return null;
      }
      return { id: payload.sub, roles: roles as UserRole[] };
    } catch {
      return null;
    }
  }
}
