import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AuthErrorCode } from '@whereisit/shared-models';
import { and, eq, isNull } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { uuidv7 } from 'uuidv7';
import { DB, type Database, type Executor } from '../db/database';
import { authSessions, sessionRevokeReason } from '../db/schema';
import { authError } from './auth-errors';
import { sha256 } from './hashing';

export const REFRESH_TOKEN_TTL_SECONDS = 60 * 24 * 3600;

/**
 * A token rotated less than this long ago is "superseded", not "reused": two
 * refreshes raced (two browser tabs, or a retry after a dropped response).
 * The loser gets a 401 it can retry, and the session stays up. After this,
 * presenting a rotated token signs that device out.
 */
export const REFRESH_REUSE_GRACE_SECONDS = 30;

export type RevokeReason = (typeof sessionRevokeReason.enumValues)[number];

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
  familyId: string;
  userId: string;
}

type RotateOutcome =
  | { next: IssuedRefreshToken }
  | { error: AuthErrorCode; reusedBy?: { userId: string; familyId: string } };

/**
 * Opaque, single-use refresh tokens (ADR-0006). Each refresh returns the next
 * token of the same family; presenting an old one revokes the family, so a
 * stolen token stops working for both the thief and the owner.
 */
@Injectable()
export class RefreshTokens {
  private readonly logger = new Logger('RefreshTokens');

  constructor(@Inject(DB) private readonly db: Database) {}

  /** Starts a family: one sign-in on one device. */
  start(userId: string, now = new Date()): Promise<IssuedRefreshToken> {
    return this.insert(this.db, userId, uuidv7(), now);
  }

  /** Exchanges a token for the next one in its family. */
  async rotate(token: string, now = new Date()): Promise<IssuedRefreshToken> {
    // Errors are returned, not thrown, so the revocation on reuse is committed.
    const outcome = await this.db.transaction(async (tx): Promise<RotateOutcome> => {
      const [current] = await tx
        .select()
        .from(authSessions)
        .where(eq(authSessions.refreshTokenHash, sha256(token)))
        .limit(1);
      if (!current || current.revokedAt || current.expiresAt <= now) {
        return { error: 'refresh_token_invalid' };
      }
      if (current.rotatedAt) {
        if (now.getTime() - current.rotatedAt.getTime() < REFRESH_REUSE_GRACE_SECONDS * 1000) {
          return { error: 'refresh_token_superseded' };
        }
        await this.revokeFamily(current.familyId, 'token_reuse', now, tx);
        return {
          error: 'refresh_token_invalid',
          reusedBy: { userId: current.userId, familyId: current.familyId },
        };
      }
      const [claimed] = await tx
        .update(authSessions)
        .set({ rotatedAt: now })
        .where(
          and(
            eq(authSessions.id, current.id),
            isNull(authSessions.rotatedAt),
            isNull(authSessions.revokedAt),
          ),
        )
        .returning({ id: authSessions.id });
      if (!claimed) return { error: 'refresh_token_superseded' };
      return { next: await this.insert(tx, current.userId, current.familyId, now) };
    });

    if ('next' in outcome) return outcome.next;
    if (outcome.reusedBy) {
      this.logger.warn(
        `Refresh token reused; signed out session family ${outcome.reusedBy.familyId} of user ${outcome.reusedBy.userId}`,
      );
    }
    throw authError(outcome.error);
  }

  /** Signs out the device the token belongs to. Unknown tokens are ignored. */
  async revokeFamilyOf(token: string, reason: RevokeReason, now = new Date()): Promise<void> {
    const [row] = await this.db
      .select({ familyId: authSessions.familyId })
      .from(authSessions)
      .where(eq(authSessions.refreshTokenHash, sha256(token)))
      .limit(1);
    if (row) await this.revokeFamily(row.familyId, reason, now);
  }

  async revokeFamily(
    familyId: string,
    reason: RevokeReason,
    now = new Date(),
    executor: Executor = this.db,
  ): Promise<void> {
    await executor
      .update(authSessions)
      .set({ revokedAt: now, revokedReason: reason })
      .where(and(eq(authSessions.familyId, familyId), isNull(authSessions.revokedAt)));
  }

  /** Signs the person out on every device. */
  async revokeAllForUser(userId: string, reason: RevokeReason, now = new Date()): Promise<void> {
    await this.db
      .update(authSessions)
      .set({ revokedAt: now, revokedReason: reason })
      .where(and(eq(authSessions.userId, userId), isNull(authSessions.revokedAt)));
  }

  private async insert(
    executor: Executor,
    userId: string,
    familyId: string,
    now: Date,
  ): Promise<IssuedRefreshToken> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);
    await executor
      .insert(authSessions)
      .values({ userId, familyId, refreshTokenHash: sha256(token), expiresAt, createdAt: now });
    return { token, expiresAt, familyId, userId };
  }
}
