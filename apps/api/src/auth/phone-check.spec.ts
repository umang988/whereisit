import { HttpException, Logger } from '@nestjs/common';
import type { AuthErrorCode } from '@whereisit/shared-models';
import { eq, sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import type { Pool } from 'pg';
import { inject } from 'vitest';
import { RateLimiter, TooManyRequestsException } from '../common/rate-limit';
import { type Env, validateEnv } from '../config/env';
import type { Database } from '../db/database';
import { otpChallenges, users } from '../db/schema';
import { GeoService } from '../geo/geo.service';
import { RecordingWhatsAppSender } from '../test/recording-whatsapp-sender';
import { testMediaService } from '../test/test-media';
import { connectTestDatabase } from '../test/test-database';
import { UsersService } from '../users/users.service';
import { authErrorCode } from './auth-errors';
import { PHONE_CODE, PhoneCheckService } from './phone-check';

/** A random Indian mobile number in E.164, so tests don't share numbers. */
const newPhone = () => `+919${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`;

async function expectAuthError(promise: Promise<unknown>, code: AuthErrorCode) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpException);
  expect(authErrorCode(error)).toBe(code);
}

async function expectTooManyRequests(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(TooManyRequestsException);
  return (error as TooManyRequestsException).retryAfterSeconds;
}

describe('Phone check (database)', () => {
  let pool: Pool;
  let db: Database;
  let env: Env;
  let usersService: UsersService;
  let whatsapp: RecordingWhatsAppSender;
  let phoneCheck: PhoneCheckService;
  let ipCount = 0;
  const ip = () => `198.51.100.${++ipCount % 250}`;

  beforeAll(() => {
    Logger.overrideLogger(false);
    ({ pool, db } = connectTestDatabase());
    env = validateEnv({ NODE_ENV: 'test', DATABASE_URL: inject('databaseUrl') });
    usersService = new UsersService(db, env, new GeoService(db), testMediaService(db));
    whatsapp = new RecordingWhatsAppSender();
    phoneCheck = new PhoneCheckService(db, env, usersService, whatsapp, new RateLimiter());
  });

  afterAll(() => pool.end());

  async function newUser() {
    return usersService.create({ email: null, displayName: 'Asha', termsVersion: '2026-12-13' });
  }

  /** Moves every sent code two minutes into the past, past the wait between codes. */
  async function letResendWaitPass() {
    await db
      .update(otpChallenges)
      .set({ createdAt: sql`${otpChallenges.createdAt} - interval '2 minutes'` });
  }

  async function verifyPhone(userId: string, phone = newPhone()) {
    await phoneCheck.start(userId, phone, ip());
    return phoneCheck.verify(userId, phone, whatsapp.lastCode(phone), ip());
  }

  it('sends a code on WhatsApp and stores neither the number nor the code', async () => {
    const user = await newUser();
    const phone = newPhone();
    await expect(phoneCheck.start(user.id, phone, ip())).resolves.toEqual({
      expiresInSeconds: 600,
      resendAfterSeconds: 45,
    });
    const code = whatsapp.lastCode(phone);
    expect(code).toMatch(/^\d{6}$/);

    const rows = await db.select().from(otpChallenges).where(eq(otpChallenges.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ purpose: 'verify_phone', channel: 'whatsapp' });
    expect(JSON.stringify(rows)).not.toContain(phone.slice(3));
    expect(rows[0].codeHash).not.toContain(code);
  });

  it('verifies the number, encrypted and hashed, and shows its owner a masked copy', async () => {
    const user = await newUser();
    const phone = newPhone();
    const me = await verifyPhone(user.id, phone);
    expect(me.phone).toEqual({
      masked: `+91 ••••• •${phone.slice(-4)}`,
      verifiedAt: expect.any(String),
    });

    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row.phoneVerifiedAt).toBeInstanceOf(Date);
    expect(JSON.stringify(row)).not.toContain(phone.slice(3));
    expect(row.phoneHash).toBeTruthy();
  });

  it('counts wrong tries down, then asks for a new code', async () => {
    const user = await newUser();
    const phone = newPhone();
    await phoneCheck.start(user.id, phone, ip());
    const code = whatsapp.lastCode(phone);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let left = PHONE_CODE.maxAttempts - 1; left > 0; left--) {
      await expectAuthError(phoneCheck.verify(user.id, phone, wrong, ip()), 'code_wrong');
    }
    await expectAuthError(phoneCheck.verify(user.id, phone, wrong, ip()), 'code_attempts_used');
    await expectAuthError(phoneCheck.verify(user.id, phone, code, ip()), 'code_attempts_used');
  });

  it("doesn't accept a code sent for another account", async () => {
    const asha = await newUser();
    const ravi = await newUser();
    const phone = newPhone();
    await phoneCheck.start(asha.id, phone, ip());
    await expectAuthError(
      phoneCheck.verify(ravi.id, phone, whatsapp.lastCode(phone), ip()),
      'code_expired',
    );
  });

  it('allows one account per phone, and says so only after the code proves the number', async () => {
    const phone = newPhone();
    const first = await newUser();
    await verifyPhone(first.id, phone);

    const second = await newUser();
    await letResendWaitPass();
    // Sending works as usual, so nobody can probe which numbers have accounts.
    await phoneCheck.start(second.id, phone, ip());
    await expectAuthError(
      phoneCheck.verify(second.id, phone, whatsapp.lastCode(phone), ip()),
      'phone_taken',
    );
    const [row] = await db.select().from(users).where(eq(users.id, second.id));
    expect(row.phoneVerifiedAt).toBeNull();
  });

  it('verifies a phone once, and a repeated submit succeeds again', async () => {
    const user = await newUser();
    const phone = newPhone();
    await phoneCheck.start(user.id, phone, ip());
    const code = whatsapp.lastCode(phone);
    const me = await phoneCheck.verify(user.id, phone, code, ip());
    await expect(phoneCheck.verify(user.id, phone, code, ip())).resolves.toEqual(me);

    await expectAuthError(phoneCheck.start(user.id, newPhone(), ip()), 'phone_already_verified');
    await expectAuthError(
      phoneCheck.verify(user.id, newPhone(), '123456', ip()),
      'phone_already_verified',
    );
  });

  it('waits between codes and caps codes per number, whichever account asks', async () => {
    const phone = newPhone();
    const user = await newUser();
    await phoneCheck.start(user.id, phone, ip());
    const wait = await expectTooManyRequests(phoneCheck.start(user.id, phone, ip()));
    expect(wait).toBeGreaterThan(40);
    expect(wait).toBeLessThanOrEqual(45);

    const other = await newUser();
    await expectTooManyRequests(phoneCheck.start(other.id, phone, ip()));
    for (let sent = 1; sent < PHONE_CODE.perDestinationPerHour; sent++) {
      await letResendWaitPass();
      await phoneCheck.start(sent % 2 ? other.id : user.id, phone, ip());
    }
    await letResendWaitPass();
    const hourWait = await expectTooManyRequests(phoneCheck.start(user.id, phone, ip()));
    expect(hourWait).toBeGreaterThan(50 * 60);
  });

  it('caps codes per account across numbers', async () => {
    const user = await newUser();
    for (let sent = 0; sent < PHONE_CODE.perUserPerDay; sent++) {
      await phoneCheck.start(user.id, newPhone(), ip());
    }
    const wait = await expectTooManyRequests(phoneCheck.start(user.id, newPhone(), ip()));
    expect(wait).toBeGreaterThan(23 * 3600);
  });

  it("doesn't count a code WhatsApp refused", async () => {
    const user = await newUser();
    const phone = newPhone();
    whatsapp.failNext = true;
    await expectAuthError(phoneCheck.start(user.id, phone, ip()), 'whatsapp_not_sent');
    const rows = await db.select().from(otpChallenges).where(eq(otpChallenges.userId, user.id));
    expect(rows).toHaveLength(0);
    // No wait either: the person can try again straight away.
    await expect(phoneCheck.start(user.id, phone, ip())).resolves.toBeDefined();
  });
});
