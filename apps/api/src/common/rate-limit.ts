import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  Global,
  HttpException,
  HttpStatus,
  Injectable,
  Module,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { RateLimitedErrorDto } from '@whereisit/shared-models';
import type { Response } from 'express';

export interface RateLimit {
  /** Requests allowed per window. */
  limit: number;
  windowSeconds: number;
}

export class TooManyRequestsException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    const body: RateLimitedErrorDto = {
      statusCode: 429,
      code: 'rate_limited',
      message: 'Too many tries. Wait a little and try again.',
      retryAfterSeconds,
    };
    super(body, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/**
 * Fixed-window counters per key, for limits per network address and similar.
 * Kept in memory: correct for one API instance (the closed beta). S08 moves
 * the counters to Redis so every instance shares them; callers don't change.
 * Limits that must survive a restart, such as codes sent to one address, are
 * counted from the database instead.
 */
@Injectable()
export class RateLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();
  private hitsSinceSweep = 0;

  /** Counts one hit against `key`; throws 429 once the window's limit is used up. */
  async consume(key: string, { limit, windowSeconds }: RateLimit, now = Date.now()): Promise<void> {
    this.sweep(now);
    let window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + windowSeconds * 1000 };
      this.windows.set(key, window);
    }
    window.count += 1;
    if (window.count > limit) {
      throw new TooManyRequestsException(Math.max(1, Math.ceil((window.resetAt - now) / 1000)));
    }
  }

  /** Drops finished windows now and then, so memory stays bounded. */
  private sweep(now: number): void {
    if (++this.hitsSinceSweep < 1000) return;
    this.hitsSinceSweep = 0;
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
  }
}

/** Adds the standard `Retry-After` header to 429 answers. */
@Catch(TooManyRequestsException)
export class TooManyRequestsFilter implements ExceptionFilter<TooManyRequestsException> {
  catch(exception: TooManyRequestsException, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(exception.getStatus())
      .setHeader('Retry-After', String(exception.retryAfterSeconds))
      .json(exception.getResponse());
  }
}

@Global()
@Module({
  providers: [RateLimiter, { provide: APP_FILTER, useClass: TooManyRequestsFilter }],
  exports: [RateLimiter],
})
export class RateLimitModule {}
