import { Inject, Injectable, Logger } from '@nestjs/common';
import type { EmailCodeSentDto } from '@whereisit/shared-models';
import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { uuidv7 } from 'uuidv7';
import { TooManyRequestsException } from '../common/rate-limit';
import { ENV, type Env } from '../config/env';
import { DB, type Database } from '../db/database';
import { otpChallenges } from '../db/schema';
import { EmailSender } from '../email/email';
import { authError } from './auth-errors';
import { keyedHash, sameHash } from './hashing';
import { signInCodeEmail } from './sign-in-code-email';

/** AUTH-06: 6 digits, valid 10 minutes, 5 tries. Limits per address keep the email bill and guessing down. */
export const EMAIL_CODE = {
  ttlSeconds: 10 * 60,
  maxAttempts: 5,
  resendAfterSeconds: 30,
  perAddressPerHour: 5,
  perAddressPerDay: 10,
} as const;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Sign-in codes sent by email. Only the newest code sent to an address works;
 * asking again replaces the previous one. The address is stored only as a
 * keyed hash, and the code only as a keyed hash of the challenge id and code.
 */
@Injectable()
export class EmailCodes {
  private readonly logger = new Logger('EmailCodes');

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly sender: EmailSender,
  ) {}

  /** Sends a code. Answers the same whether or not the address has an account. */
  async send(email: string, now = new Date()): Promise<EmailCodeSentDto> {
    const destinationHash = this.destinationHash(email);
    await this.checkAddressLimits(destinationHash, now);

    const id = uuidv7();
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.db.insert(otpChallenges).values({
      id,
      purpose: 'sign_in',
      channel: 'email',
      destinationHash,
      codeHash: this.codeHash(id, code),
      expiresAt: new Date(now.getTime() + EMAIL_CODE.ttlSeconds * 1000),
      createdAt: now,
    });

    try {
      await this.sender.send(signInCodeEmail(email, code, EMAIL_CODE.ttlSeconds / 60));
    } catch (error) {
      // Nobody received this code, so it shouldn't count against the address's limits.
      await this.db.delete(otpChallenges).where(eq(otpChallenges.id, id));
      this.logger.error(
        `Sign-in email not sent: ${error instanceof Error ? error.message : error}`,
      );
      throw authError('email_not_sent');
    }
    return {
      expiresInSeconds: EMAIL_CODE.ttlSeconds,
      resendAfterSeconds: EMAIL_CODE.resendAfterSeconds,
    };
  }

  /** Returns when `code` is the newest live code for this address and marks it used; throws an auth error otherwise. */
  async verify(email: string, code: string, now = new Date()): Promise<void> {
    const [challenge] = await this.db
      .select()
      .from(otpChallenges)
      .where(
        and(
          eq(otpChallenges.destinationHash, this.destinationHash(email)),
          eq(otpChallenges.purpose, 'sign_in'),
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
          lt(otpChallenges.attempts, EMAIL_CODE.maxAttempts),
          isNull(otpChallenges.consumedAt),
        ),
      )
      .returning({ attempts: otpChallenges.attempts });
    if (!counted) throw authError('code_attempts_used');

    if (!sameHash(this.codeHash(challenge.id, code), challenge.codeHash)) {
      const attemptsLeft = EMAIL_CODE.maxAttempts - counted.attempts;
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

  /** A short wait between codes, then at most 5 an hour and 10 a day per address. */
  private async checkAddressLimits(destinationHash: string, now: Date): Promise<void> {
    const sent = await this.db
      .select({ createdAt: otpChallenges.createdAt })
      .from(otpChallenges)
      .where(
        and(
          eq(otpChallenges.destinationHash, destinationHash),
          eq(otpChallenges.purpose, 'sign_in'),
          gt(otpChallenges.createdAt, new Date(now.getTime() - DAY_MS)),
        ),
      )
      .orderBy(desc(otpChallenges.createdAt));
    const ages = sent.map((row) => now.getTime() - row.createdAt.getTime());
    const waitUntilOlderThan = (age: number, limitMs: number) => {
      throw new TooManyRequestsException(Math.max(1, Math.ceil((limitMs - age) / 1000)));
    };

    if (ages.length > 0 && ages[0] < EMAIL_CODE.resendAfterSeconds * 1000) {
      waitUntilOlderThan(ages[0], EMAIL_CODE.resendAfterSeconds * 1000);
    }
    const lastHour = ages.filter((age) => age < HOUR_MS);
    if (lastHour.length >= EMAIL_CODE.perAddressPerHour) {
      waitUntilOlderThan(lastHour[EMAIL_CODE.perAddressPerHour - 1], HOUR_MS);
    }
    if (ages.length >= EMAIL_CODE.perAddressPerDay) {
      waitUntilOlderThan(ages[EMAIL_CODE.perAddressPerDay - 1], DAY_MS);
    }
  }

  private destinationHash(email: string): string {
    return keyedHash(this.env.AUTH_HASH_SECRET, `email:${email}`);
  }

  private codeHash(challengeId: string, code: string): string {
    return keyedHash(this.env.AUTH_HASH_SECRET, `otp:${challengeId}:${code}`);
  }
}
