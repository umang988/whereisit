import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Injectable,
  Ip,
  Logger,
  Post,
} from '@nestjs/common';
import {
  type CodeSentDto,
  type MeDto,
  phoneCheckStartSchema,
  phoneCheckVerifySchema,
} from '@whereisit/shared-models';
import type { z } from 'zod';
import { type RateLimit, RateLimiter } from '../common/rate-limit';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ENV, type Env } from '../config/env';
import { DB, type Database } from '../db/database';
import { UsersService } from '../users/users.service';
import { WhatsAppSender } from '../whatsapp/whatsapp';
import type { AuthUser } from './access-tokens';
import { authError } from './auth-errors';
import { CurrentUser } from './auth.guard';
import { CodeChallenges, type CodePolicy } from './code-challenges';
import { phoneHash } from './hashing';

/**
 * AUTH-08: a WhatsApp message costs money, so the limits are tighter than for
 * email. Per number, whichever account asks: a 45 s wait, 3 an hour, 5 a day.
 * Per account: 5 a day across numbers.
 */
export const PHONE_CODE = {
  purpose: 'verify_phone',
  channel: 'whatsapp',
  ttlSeconds: 10 * 60,
  maxAttempts: 5,
  resendAfterSeconds: 45,
  perDestinationPerHour: 3,
  perDestinationPerDay: 5,
  perUserPerDay: 5,
} as const satisfies CodePolicy;

/** Per network address, generous for carrier NAT; the tight limits are per number and account. */
export const PHONE_IP_LIMITS = {
  send: { limit: 20, windowSeconds: 3600 },
  verify: { limit: 60, windowSeconds: 600 },
} satisfies Record<string, RateLimit>;

/**
 * The one-time phone check (AUTH-08). The number is checked against other
 * accounts only after the code proves the person holds it, so nobody can use
 * this to find out whether a number has an account.
 */
@Injectable()
export class PhoneCheckService {
  private readonly logger = new Logger('PhoneCheck');
  private readonly challenges: CodeChallenges;

  constructor(
    @Inject(DB) db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly users: UsersService,
    private readonly sender: WhatsAppSender,
    private readonly limiter: RateLimiter,
  ) {
    this.challenges = new CodeChallenges(db, env.AUTH_HASH_SECRET, PHONE_CODE);
  }

  async start(userId: string, phone: string, ip: string): Promise<CodeSentDto> {
    await this.limiter.consume(`phone:send:${ip}`, PHONE_IP_LIMITS.send);
    const user = await this.users.findById(userId);
    if (!user) throw authError('access_token_invalid');
    if (user.phoneVerifiedAt) throw authError('phone_already_verified');

    const { id, code } = await this.challenges.create(this.target(userId, phone));
    try {
      await this.sender.sendCode({ to: phone, code });
    } catch (error) {
      // Nobody received this code, so it shouldn't count against the limits.
      await this.challenges.discard(id);
      this.logger.error(
        `Phone code not sent: ${error instanceof Error ? error.message : error}`,
      );
      throw authError('whatsapp_not_sent');
    }
    return {
      expiresInSeconds: PHONE_CODE.ttlSeconds,
      resendAfterSeconds: PHONE_CODE.resendAfterSeconds,
    };
  }

  async verify(userId: string, phone: string, code: string, ip: string): Promise<MeDto> {
    await this.limiter.consume(`phone:verify:${ip}`, PHONE_IP_LIMITS.verify);
    const user = await this.users.findById(userId);
    if (!user) throw authError('access_token_invalid');
    if (user.phoneVerifiedAt) {
      // A repeated submit (a double tap, a retry after a lost answer) succeeds again.
      if (this.users.hasPhone(user, phone)) return this.users.toMe(user);
      throw authError('phone_already_verified');
    }

    await this.challenges.verify(this.target(userId, phone), code);
    const result = await this.users.setVerifiedPhone(userId, phone);
    if (result === 'taken') {
      this.logger.warn(`User ${userId} proved a number that another account already has`);
      throw authError('phone_taken');
    }
    if (result === 'already') {
      const current = await this.users.findById(userId);
      if (current && this.users.hasPhone(current, phone)) return this.users.toMe(current);
      throw authError('phone_already_verified');
    }
    return this.users.toMe(result);
  }

  private target(userId: string, phone: string) {
    return { destinationHash: phoneHash(this.env.AUTH_HASH_SECRET, phone), userId };
  }
}

@Controller('me/phone')
export class PhoneCheckController {
  constructor(private readonly phoneCheck: PhoneCheckService) {}

  /** Sends a code on WhatsApp to an Indian mobile number. */
  @Post('start')
  @HttpCode(202)
  start(
    @CurrentUser() caller: AuthUser,
    @Body(new ZodValidationPipe(phoneCheckStartSchema)) body: z.output<typeof phoneCheckStartSchema>,
    @Ip() ip: string,
  ): Promise<CodeSentDto> {
    return this.phoneCheck.start(caller.id, body.phone, ip);
  }

  /** Checks the code and links the number to the account. Answers with the updated person. */
  @Post('verify')
  @HttpCode(200)
  verify(
    @CurrentUser() caller: AuthUser,
    @Body(new ZodValidationPipe(phoneCheckVerifySchema))
    body: z.output<typeof phoneCheckVerifySchema>,
    @Ip() ip: string,
  ): Promise<MeDto> {
    return this.phoneCheck.verify(caller.id, body.phone, body.code, ip);
  }
}
