import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { uuidv7 } from 'uuidv7';
import { TooManyRequestsException } from '../common/rate-limit';
import type { Database } from '../db/database';
import { otpChallenges } from '../db/schema';
import { authError } from './auth-errors';
import { keyedHash, sameHash } from './hashing';

/** How codes of one kind behave: lifetime, tries and sending limits. */
export interface CodePolicy {
  purpose: 'sign_in' | 'verify_phone';
  channel: 'email' | 'whatsapp';
  ttlSeconds: number;
  maxAttempts: number;
  /** The wait between two codes to the same destination. */
  resendAfterSeconds: number;
  perDestinationPerHour: number;
  perDestinationPerDay: number;
  /** For codes sent for a signed-in account: codes it may ask for in a day, across destinations. */
  perUserPerDay?: number;
}

/** Where a code goes, and for which account (phone codes only). */
export interface CodeTarget {
  /** Keyed hash of the address or number. */
  destinationHash: string;
  userId?: string;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Six-digit one-time codes kept in `otp_challenges`, shared by sign-in
 * emails and the WhatsApp phone check. Only the newest code for a target
 * works: asking again replaces the previous one. Codes are stored only as a
 * keyed hash of the challenge id and code. Limits are counted from the table,
 * so they survive restarts and hold across API instances.
 */
export class CodeChallenges {
  constructor(
    private readonly db: Database,
    private readonly hashSecret: string,
    readonly policy: CodePolicy,
  ) {}

  /** Checks the sending limits, then stores a new code. Throws 429 when a limit is reached. */
  async create(target: CodeTarget, now = new Date()): Promise<{ id: string; code: string }> {
    await this.checkLimits(target, now);
    const id = uuidv7();
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.db.insert(otpChallenges).values({
      id,
      purpose: this.policy.purpose,
      channel: this.policy.channel,
      destinationHash: target.destinationHash,
      userId: target.userId ?? null,
      codeHash: this.codeHash(id, code),
      expiresAt: new Date(now.getTime() + this.policy.ttlSeconds * 1000),
      createdAt: now,
    });
    return { id, code };
  }

  /** Forgets a code that was never delivered, so it doesn't count against the limits. */
  async discard(id: string): Promise<void> {
    await this.db.delete(otpChallenges).where(eq(otpChallenges.id, id));
  }

  /** Returns when `code` is the newest live code for the target and marks it used; throws an auth error otherwise. */
  async verify(target: CodeTarget, code: string, now = new Date()): Promise<void> {
    const [challenge] = await this.db
      .select()
      .from(otpChallenges)
      .where(
        and(
          eq(otpChallenges.destinationHash, target.destinationHash),
          eq(otpChallenges.purpose, this.policy.purpose),
          target.userId ? eq(otpChallenges.userId, target.userId) : isNull(otpChallenges.userId),
        ),
      )
      .orderBy(desc(otpChallenges.createdAt), desc(otpChallenges.id))
      .limit(1);
    if (!challenge || challenge.consumedAt || challenge.expiresAt <= now) {
      throw authError('code_expired');
    }

    // Count the try before comparing, in one statement, so parallel guesses can't exceed the limit.
    const [counted] = await this.db
      .update(otpChallenges)
      .set({ attempts: sql`${otpChallenges.attempts} + 1` })
      .where(
        and(
          eq(otpChallenges.id, challenge.id),
          lt(otpChallenges.attempts, this.policy.maxAttempts),
          isNull(otpChallenges.consumedAt),
        ),
      )
      .returning({ attempts: otpChallenges.attempts });
    if (!counted) throw authError('code_attempts_used');

    if (!sameHash(this.codeHash(challenge.id, code), challenge.codeHash)) {
      const attemptsLeft = this.policy.maxAttempts - counted.attempts;
      throw attemptsLeft > 0
        ? authError('code_wrong', { attemptsLeft })
        : authError('code_attempts_used');
    }

    const [consumed] = await this.db
      .update(otpChallenges)
      .set({ consumedAt: now })
      .where(and(eq(otpChallenges.id, challenge.id), isNull(otpChallenges.consumedAt)))
      .returning({ id: otpChallenges.id });
    // A parallel request with the same code got there first.
    if (!consumed) throw authError('code_expired');
  }

  /**
   * Per destination: a short wait between codes, then hourly and daily caps,
   * whichever account asks. Per account (phone codes): a daily cap across numbers.
   */
  private async checkLimits(target: CodeTarget, now: Date): Promise<void> {
    const { policy } = this;
    const dayAgo = new Date(now.getTime() - DAY_MS);
    const ages = await this.sentAges(
      eq(otpChallenges.destinationHash, target.destinationHash),
      dayAgo,
      now,
    );
    if (ages.length > 0 && ages[0] < policy.resendAfterSeconds * 1000) {
      waitUntilOlderThan(ages[0], policy.resendAfterSeconds * 1000);
    }
    const lastHour = ages.filter((age) => age < HOUR_MS);
    if (lastHour.length >= policy.perDestinationPerHour) {
      waitUntilOlderThan(lastHour[policy.perDestinationPerHour - 1], HOUR_MS);
    }
    if (ages.length >= policy.perDestinationPerDay) {
      waitUntilOlderThan(ages[policy.perDestinationPerDay - 1], DAY_MS);
    }

    if (target.userId && policy.perUserPerDay !== undefined) {
      const byUser = await this.sentAges(eq(otpChallenges.userId, target.userId), dayAgo, now);
      if (byUser.length >= policy.perUserPerDay) {
        waitUntilOlderThan(byUser[policy.perUserPerDay - 1], DAY_MS);
      }
    }
  }

  /** Ages in milliseconds of this policy's codes matching `filter` in the last day, newest first. */
  private async sentAges(filter: ReturnType<typeof eq>, since: Date, now: Date): Promise<number[]> {
    const rows = await this.db
      .select({ createdAt: otpChallenges.createdAt })
      .from(otpChallenges)
      .where(
        and(filter, eq(otpChallenges.purpose, this.policy.purpose), gt(otpChallenges.createdAt, since)),
      )
      .orderBy(desc(otpChallenges.createdAt));
    return rows.map((row) => now.getTime() - row.createdAt.getTime());
  }

  private codeHash(challengeId: string, code: string): string {
    return keyedHash(this.hashSecret, `otp:${challengeId}:${code}`);
  }
}

function waitUntilOlderThan(age: number, limitMs: number): never {
  throw new TooManyRequestsException(Math.max(1, Math.ceil((limitMs - age) / 1000)));
}
