import { Inject, Injectable, Logger } from '@nestjs/common';
import type { EmailCodeSentDto } from '@whereisit/shared-models';
import { ENV, type Env } from '../config/env';
import { DB, type Database } from '../db/database';
import { EmailSender } from '../email/email';
import { authError } from './auth-errors';
import { CodeChallenges, type CodePolicy } from './code-challenges';
import { keyedHash } from './hashing';
import { signInCodeEmail } from './sign-in-code-email';

/** AUTH-06: 6 digits, valid 10 minutes, 5 tries. Limits per address keep the email bill and guessing down. */
export const EMAIL_CODE = {
  purpose: 'sign_in',
  channel: 'email',
  ttlSeconds: 10 * 60,
  maxAttempts: 5,
  resendAfterSeconds: 30,
  perDestinationPerHour: 5,
  perDestinationPerDay: 10,
} as const satisfies CodePolicy;

/** Sign-in codes sent by email. The address is stored only as a keyed hash. */
@Injectable()
export class EmailCodes {
  private readonly logger = new Logger('EmailCodes');
  private readonly challenges: CodeChallenges;

  constructor(
    @Inject(DB) db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly sender: EmailSender,
  ) {
    this.challenges = new CodeChallenges(db, env.AUTH_HASH_SECRET, EMAIL_CODE);
  }

  /** Sends a code. Answers the same whether or not the address has an account. */
  async send(email: string, now = new Date()): Promise<EmailCodeSentDto> {
    const { id, code } = await this.challenges.create(this.target(email), now);
    try {
      await this.sender.send(signInCodeEmail(email, code, EMAIL_CODE.ttlSeconds / 60));
    } catch (error) {
      // Nobody received this code, so it shouldn't count against the address's limits.
      await this.challenges.discard(id);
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
  verify(email: string, code: string, now = new Date()): Promise<void> {
    return this.challenges.verify(this.target(email), code, now);
  }

  private target(email: string) {
    return { destinationHash: keyedHash(this.env.AUTH_HASH_SECRET, `email:${email}`) };
  }
}
