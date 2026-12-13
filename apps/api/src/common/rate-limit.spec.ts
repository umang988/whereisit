import { RateLimiter, TooManyRequestsException } from './rate-limit';

describe('RateLimiter', () => {
  const limit = { limit: 3, windowSeconds: 60 };

  it('allows up to the limit in a window, then refuses with the wait', async () => {
    const limiter = new RateLimiter();
    const start = 1_000_000;
    for (let i = 0; i < 3; i++) await limiter.consume('k', limit, start + i);

    const refused = await limiter.consume('k', limit, start + 20_000).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(TooManyRequestsException);
    expect((refused as TooManyRequestsException).retryAfterSeconds).toBe(40);
    expect((refused as TooManyRequestsException).getResponse()).toMatchObject({
      statusCode: 429,
      code: 'rate_limited',
      retryAfterSeconds: 40,
    });
  });

  it('starts a fresh window once the old one ends', async () => {
    const limiter = new RateLimiter();
    for (let i = 0; i < 3; i++) await limiter.consume('k', limit, 0);
    await expect(limiter.consume('k', limit, 60_000)).resolves.toBeUndefined();
  });

  it('counts each key on its own', async () => {
    const limiter = new RateLimiter();
    for (let i = 0; i < 3; i++) await limiter.consume('a', limit, 0);
    await expect(limiter.consume('b', limit, 0)).resolves.toBeUndefined();
  });
});
