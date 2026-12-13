import { HttpException, Logger } from '@nestjs/common';
import { type AuthErrorCode, USER_ROLES } from '@whereisit/shared-models';
import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { inject } from 'vitest';
import { RateLimiter, TooManyRequestsException } from '../common/rate-limit';
import { validateEnv } from '../config/env';
import type { Database } from '../db/database';
import { authSessions, otpChallenges, userIdentities, userRole, users } from '../db/schema';
import {
  APPLE_CLIENT_ID,
  fakeIdentityProviders,
  type FakeIdentityProviders,
  GOOGLE_CLIENT_ID,
} from '../test/fake-identity-providers';
import { RecordingEmailSender } from '../test/recording-email-sender';
import { GeoService } from '../geo/geo.service';
import { testMediaService } from '../test/test-media';
import { connectTestDatabase } from '../test/test-database';
import { UsersService } from '../users/users.service';
import { AccessTokens } from './access-tokens';
import { authErrorCode } from './auth-errors';
import { AuthService } from './auth.service';
import { EMAIL_CODE, EmailCodes } from './email-codes';
import { IdTokenVerifier } from './id-tokens';
import {
  REFRESH_REUSE_GRACE_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  RefreshTokens,
} from './refresh-tokens';

/** A published terms version, as the app sends it. */
const TERMS_VERSION = '2026-12-13';

const newEmail = () => `person-${randomUUID()}@example.com`;
const minutes = (n: number) => n * 60_000;

async function expectAuthError(promise: Promise<unknown>, code: AuthErrorCode) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpException);
  expect(authErrorCode(error)).toBe(code);
  return error as HttpException;
}

async function expectTooManyRequests(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(TooManyRequestsException);
  return (error as TooManyRequestsException).retryAfterSeconds;
}

describe('Auth (database)', () => {
  let pool: Pool;
  let db: Database;
  let mail: RecordingEmailSender;
  let emailCodes: EmailCodes;
  let refreshTokens: RefreshTokens;
  let accessTokens: AccessTokens;
  let auth: AuthService;
  let providers: FakeIdentityProviders;
  let ipCount = 0;
  /** A fresh network address per call, so per-address limits don't couple tests. */
  const ip = () => `203.0.113.${++ipCount}`;
  const context = () => ({ ip: ip(), termsVersion: TERMS_VERSION });

  beforeAll(async () => {
    // Expected warnings (reuse detected, email refused) would clutter the output.
    Logger.overrideLogger(false);
    ({ pool, db } = connectTestDatabase());
    providers = await fakeIdentityProviders();
    const env = validateEnv({
      NODE_ENV: 'test',
      DATABASE_URL: inject('databaseUrl'),
      GOOGLE_CLIENT_IDS: GOOGLE_CLIENT_ID,
      APPLE_CLIENT_IDS: APPLE_CLIENT_ID,
    });
    mail = new RecordingEmailSender();
    emailCodes = new EmailCodes(db, env, mail);
    refreshTokens = new RefreshTokens(db);
    accessTokens = new AccessTokens(env);
    auth = new AuthService(
      db,
      new UsersService(db, env, new GeoService(db), testMediaService(db)),
      emailCodes,
      new IdTokenVerifier(env, providers.keys),
      refreshTokens,
      accessTokens,
      new RateLimiter(),
    );
  });

  afterAll(() => pool.end());

  /** Moves every sent code two minutes into the past, past the wait between codes. */
  async function letResendWaitPass() {
    await db
      .update(otpChallenges)
      .set({ createdAt: sql`${otpChallenges.createdAt} - interval '2 minutes'` });
  }

  async function signInByEmail(email = newEmail()) {
    await auth.sendEmailCode(email, ip());
    return auth.signInWithEmailCode(email, mail.lastCode(email), context());
  }

  it('keeps the role values in step with shared-models', () => {
    expect(userRole.enumValues).toEqual([...USER_ROLES]);
  });

  describe('email codes (AUTH-06)', () => {
    it('emails a 6-digit code and stores neither the address nor the code', async () => {
      const email = newEmail();
      await expect(auth.sendEmailCode(email, ip())).resolves.toEqual({
        expiresInSeconds: 600,
        resendAfterSeconds: 30,
      });
      const code = mail.lastCode(email);
      expect(mail.sent.at(-1)?.text).toContain(code);

      const rows = await db.select().from(otpChallenges);
      const stored = JSON.stringify(rows);
      expect(stored).not.toContain(email);
      expect(rows.some((row) => row.codeHash.includes(code))).toBe(false);
    });

    it('signs a new person in, and the code works only once', async () => {
      const email = newEmail();
      await auth.sendEmailCode(email, ip());
      const code = mail.lastCode(email);

      const session = await auth.signInWithEmailCode(email, code, context());
      expect(session.isNewUser).toBe(true);
      expect(session.user).toEqual({
        id: expect.any(String),
        email,
        displayName: null,
        photoUrl: null,
        roles: ['user'],
        homeArea: null,
        inCitySince: null,
        bornHere: false,
        phone: null,
        termsVersion: TERMS_VERSION,
      });
      await expect(accessTokens.verify(session.accessToken)).resolves.toEqual({
        id: session.user.id,
        roles: ['user'],
      });

      await expectAuthError(auth.signInWithEmailCode(email, code, context()), 'code_expired');
    });

    it('records the terms accepted at each sign-in, when they change (MOD-05)', async () => {
      const email = newEmail();
      await auth.sendEmailCode(email, ip());
      const first = await auth.signInWithEmailCode(email, mail.lastCode(email), {
        ip: ip(),
        termsVersion: '2026-01-01',
      });
      expect(first.user.termsVersion).toBe('2026-01-01');
      const [before] = await db.select().from(users).where(eq(users.id, first.user.id));

      await letResendWaitPass();
      const second = await signInByEmail(email);
      expect(second.user.termsVersion).toBe(TERMS_VERSION);
      const [after] = await db.select().from(users).where(eq(users.id, first.user.id));
      expect(after.termsAcceptedAt?.getTime()).toBeGreaterThanOrEqual(
        before.termsAcceptedAt?.getTime() ?? Infinity,
      );
      expect(after.termsVersion).toBe(TERMS_VERSION);
    });

    it('signs a returning person into the same account', async () => {
      const email = newEmail();
      const first = await signInByEmail(email);
      await letResendWaitPass();
      const second = await signInByEmail(email);
      expect(second.isNewUser).toBe(false);
      expect(second.user.id).toBe(first.user.id);
    });

    it('counts wrong tries down, then refuses even the right code', async () => {
      const email = newEmail();
      await auth.sendEmailCode(email, ip());
      const code = mail.lastCode(email);
      const wrong = code === '000000' ? '111111' : '000000';

      for (const attemptsLeft of [4, 3, 2, 1]) {
        const error = await expectAuthError(
          auth.signInWithEmailCode(email, wrong, context()),
          'code_wrong',
        );
        expect(error.getResponse()).toMatchObject({ attemptsLeft });
      }
      await expectAuthError(
        auth.signInWithEmailCode(email, wrong, context()),
        'code_attempts_used',
      );
      await expectAuthError(auth.signInWithEmailCode(email, code, context()), 'code_attempts_used');
    });

    it('expires a code after 10 minutes', async () => {
      const email = newEmail();
      const sentAt = new Date();
      await emailCodes.send(email, sentAt);
      const code = mail.lastCode(email);
      const later = new Date(sentAt.getTime() + EMAIL_CODE.ttlSeconds * 1000);
      await expectAuthError(emailCodes.verify(email, code, later), 'code_expired');
      await expect(
        emailCodes.verify(email, code, new Date(later.getTime() - 1000)),
      ).resolves.toBeUndefined();
    });

    it('accepts only the newest code sent to an address', async () => {
      const email = newEmail();
      const t0 = Date.now();
      await emailCodes.send(email, new Date(t0));
      const first = mail.lastCode(email);
      await emailCodes.send(email, new Date(t0 + 31_000));
      const second = mail.lastCode(email);
      const now = new Date(t0 + 32_000);
      if (first !== second)
        await expectAuthError(emailCodes.verify(email, first, now), 'code_wrong');
      await expect(emailCodes.verify(email, second, now)).resolves.toBeUndefined();
    });

    it('limits codes per address: a short wait, 5 an hour, 10 a day', async () => {
      const email = newEmail();
      const t0 = Date.now();
      const at = (ms: number) => new Date(t0 + ms);

      await emailCodes.send(email, at(0));
      expect(await expectTooManyRequests(emailCodes.send(email, at(10_000)))).toBe(20);

      for (const m of [1, 2, 3, 4]) await emailCodes.send(email, at(minutes(m)));
      // Five in the last hour; the first of them leaves the window at 60 minutes.
      expect(await expectTooManyRequests(emailCodes.send(email, at(minutes(5))))).toBe(55 * 60);

      for (const m of [61, 62, 63, 64]) await emailCodes.send(email, at(minutes(m)));
      await emailCodes.send(email, at(minutes(125)));
      // Ten today; the first leaves the 24-hour window at 1440 minutes.
      expect(await expectTooManyRequests(emailCodes.send(email, at(minutes(200))))).toBe(
        (1440 - 200) * 60,
      );
    });

    it("drops the code when the email can't be sent, so it doesn't count", async () => {
      const email = newEmail();
      mail.failNext = true;
      await expectAuthError(auth.sendEmailCode(email, ip()), 'email_not_sent');
      await expect(auth.sendEmailCode(email, ip())).resolves.toBeDefined();
    });
  });

  describe('Google and Apple (AUTH-02) and account linking (AUTH-07)', () => {
    it('links Google to the account with the same verified email', async () => {
      const email = newEmail();
      const byEmail = await signInByEmail(email);
      const token = await providers.googleToken({
        sub: `g-${randomUUID()}`,
        email: email.toUpperCase(),
        email_verified: true,
        name: 'Asha Rao',
      });
      const byGoogle = await auth.signInWithGoogle(token, context());
      expect(byGoogle.isNewUser).toBe(false);
      expect(byGoogle.user.id).toBe(byEmail.user.id);

      const identities = await db
        .select({ provider: userIdentities.provider })
        .from(userIdentities)
        .where(eq(userIdentities.userId, byEmail.user.id));
      expect(identities.map((i) => i.provider).sort()).toEqual(['email', 'google']);
    });

    it('creates an account from Google, named, and finds it again', async () => {
      const sub = `g-${randomUUID()}`;
      const email = newEmail();
      const claims = { sub, email, email_verified: true, name: 'Ravi Kumar' };
      const first = await auth.signInWithGoogle(await providers.googleToken(claims), context());
      expect(first).toMatchObject({ isNewUser: true, user: { email, displayName: 'Ravi Kumar' } });

      const again = await auth.signInWithGoogle(await providers.googleToken(claims), context());
      expect(again).toMatchObject({ isNewUser: false, user: { id: first.user.id } });
    });

    it('does not link on an unverified email', async () => {
      const email = newEmail();
      const byEmail = await signInByEmail(email);
      const token = await providers.googleToken({
        sub: `g-${randomUUID()}`,
        email,
        email_verified: false,
      });
      const byGoogle = await auth.signInWithGoogle(token, context());
      expect(byGoogle.isNewUser).toBe(true);
      expect(byGoogle.user.id).not.toBe(byEmail.user.id);
      expect(byGoogle.user.email).toBeNull();
    });

    it("creates an account from Apple's private relay address, with the name the app passed", async () => {
      const nonce = `nonce-${randomUUID()}`;
      const relay = `${randomUUID()}@privaterelay.appleid.com`;
      const token = await providers.appleToken(
        { sub: `apple-${randomUUID()}`, email: relay, email_verified: 'true' },
        nonce,
      );
      const session = await auth.signInWithApple(token, nonce, 'Meera', context());
      expect(session).toMatchObject({
        isNewUser: true,
        user: { email: relay, displayName: 'Meera' },
      });
    });
  });

  describe('sessions (AUTH-07)', () => {
    it('rotates the refresh token on every use', async () => {
      const session = await signInByEmail();
      const next = await auth.refresh(session.refreshToken);
      expect(next.refreshToken).not.toBe(session.refreshToken);
      expect(next.user.id).toBe(session.user.id);
      expect(next.isNewUser).toBe(false);
      await expect(auth.refresh(next.refreshToken)).resolves.toBeDefined();
    });

    it('signs the device out when an old refresh token is used again', async () => {
      const session = await signInByEmail();
      const t0 = Date.now();
      const r2 = await refreshTokens.rotate(session.refreshToken, new Date(t0));
      const afterGrace = new Date(t0 + (REFRESH_REUSE_GRACE_SECONDS + 1) * 1000);

      await expectAuthError(
        refreshTokens.rotate(session.refreshToken, afterGrace),
        'refresh_token_invalid',
      );
      // The newest token of the family is dead too: the thief and the owner are both out.
      await expectAuthError(refreshTokens.rotate(r2.token, afterGrace), 'refresh_token_invalid');

      const family = await db
        .select({ revokedReason: authSessions.revokedReason })
        .from(authSessions)
        .where(eq(authSessions.familyId, r2.familyId));
      expect(family).toHaveLength(2);
      expect(family.every((row) => row.revokedReason === 'token_reuse')).toBe(true);
    });

    it('treats a reuse within seconds as a race, not theft', async () => {
      const session = await signInByEmail();
      const t0 = Date.now();
      const r2 = await refreshTokens.rotate(session.refreshToken, new Date(t0));
      await expectAuthError(
        refreshTokens.rotate(session.refreshToken, new Date(t0 + 1000)),
        'refresh_token_superseded',
      );
      await expect(refreshTokens.rotate(r2.token, new Date(t0 + 2000))).resolves.toBeDefined();
    });

    it('refuses an expired or unknown refresh token', async () => {
      const session = await signInByEmail();
      const expired = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);
      await expectAuthError(
        refreshTokens.rotate(session.refreshToken, expired),
        'refresh_token_invalid',
      );
      await expectAuthError(auth.refresh('x'.repeat(43)), 'refresh_token_invalid');
    });

    it('signs out one device, or every device', async () => {
      const email = newEmail();
      const phone = await signInByEmail(email);
      await letResendWaitPass();
      const laptop = await signInByEmail(email);
      const tablet = await auth.signInWithGoogle(
        await providers.googleToken({ sub: `g-${randomUUID()}`, email, email_verified: true }),
        context(),
      );

      await auth.signOut(phone.refreshToken);
      await expectAuthError(auth.refresh(phone.refreshToken), 'refresh_token_invalid');
      const laptopNext = await auth.refresh(laptop.refreshToken);

      await auth.signOutEverywhere(phone.user.id);
      await expectAuthError(auth.refresh(laptopNext.refreshToken), 'refresh_token_invalid');
      await expectAuthError(auth.refresh(tablet.refreshToken), 'refresh_token_invalid');
    });

    it('refuses a suspended account at sign-in and at refresh', async () => {
      const email = newEmail();
      const session = await signInByEmail(email);
      await db.update(users).set({ status: 'suspended' }).where(eq(users.id, session.user.id));

      await expectAuthError(auth.refresh(session.refreshToken), 'account_suspended');
      await letResendWaitPass();
      await auth.sendEmailCode(email, ip());
      await expectAuthError(
        auth.signInWithEmailCode(email, mail.lastCode(email), context()),
        'account_suspended',
      );
    });
  });
});
