import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  AuthErrorDto,
  AuthSessionDto,
  CodeSentDto,
  EmailCodeSentDto,
  LocalityDto,
  MeDto,
  RateLimitedErrorDto,
  ValidationErrorDto,
} from '@whereisit/shared-models';
import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { inject } from 'vitest';
import { AppModule } from '../app/app.module';
import { configureApp } from '../app/configure-app';
import { validateEnv } from '../config/env';
import type { Database } from '../db/database';
import { authSessions, otpChallenges } from '../db/schema';
import { EmailSender } from '../email/email';
import {
  APPLE_CLIENT_ID,
  fakeIdentityProviders,
  type FakeIdentityProviders,
  GOOGLE_CLIENT_ID,
} from '../test/fake-identity-providers';
import { RecordingEmailSender } from '../test/recording-email-sender';
import { RecordingWhatsAppSender } from '../test/recording-whatsapp-sender';
import { connectTestDatabase } from '../test/test-database';
import { WhatsAppSender } from '../whatsapp/whatsapp';
import { sha256 } from './hashing';
import { ID_TOKEN_KEYS } from './id-tokens';
import { REFRESH_COOKIE } from './refresh-cookie';

/** A published terms version, as the app sends it. */
const TERMS_VERSION = '2026-12-13';

const newEmail = () => `web-${randomUUID()}@example.com`;

describe('Auth over HTTP', () => {
  let app: INestApplication;
  let baseUrl: string;
  let mail: RecordingEmailSender;
  let whatsapp: RecordingWhatsAppSender;
  let providers: FakeIdentityProviders;
  let pool: Pool;
  let db: Database;

  beforeAll(async () => {
    providers = await fakeIdentityProviders();
    mail = new RecordingEmailSender();
    whatsapp = new RecordingWhatsAppSender();
    const env = validateEnv({
      NODE_ENV: 'test',
      DATABASE_URL: inject('databaseUrl'),
      DB_POOL_MAX: '1',
      GOOGLE_CLIENT_IDS: GOOGLE_CLIENT_ID,
      APPLE_CLIENT_IDS: APPLE_CLIENT_ID,
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] })
      .overrideProvider(EmailSender)
      .useValue(mail)
      .overrideProvider(WhatsAppSender)
      .useValue(whatsapp)
      .overrideProvider(ID_TOKEN_KEYS)
      .useValue(providers.keys)
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app, env);
    await app.listen(0);
    const { port } = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}/api`;
    ({ pool, db } = connectTestDatabase());
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  async function call(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: { body?: unknown; bearer?: string; cookie?: string } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.body !== undefined) headers['content-type'] = 'application/json';
    if (options.bearer) headers['authorization'] = `Bearer ${options.bearer}`;
    if (options.cookie) headers['cookie'] = `${REFRESH_COOKIE}=${options.cookie}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await res.text();
    return { res, body: (text ? JSON.parse(text) : undefined) as unknown };
  }

  /** The refresh cookie the response set: its value ('' when cleared) and attributes. */
  function refreshCookie(res: Response) {
    const header = res.headers.getSetCookie().find((c) => c.startsWith(`${REFRESH_COOKIE}=`));
    if (!header) return undefined;
    const [pair, ...attributes] = header.split(';').map((part) => part.trim());
    return { value: pair.slice(REFRESH_COOKIE.length + 1), attributes };
  }

  async function emailCode(email: string) {
    const { res } = await call('POST', '/auth/email/start', { body: { email } });
    expect(res.status).toBe(202);
    return mail.lastCode(email);
  }

  it('signs in on the web with an email code, keeping the refresh token in a cookie', async () => {
    const email = newEmail();
    const start = await call('POST', '/auth/email/start', {
      body: { email: ` ${email.toUpperCase()} ` },
    });
    expect(start.res.status).toBe(202);
    expect(start.body as EmailCodeSentDto).toEqual({
      expiresInSeconds: 600,
      resendAfterSeconds: 30,
    });

    const code = mail.lastCode(email);
    const pasted = `${code.slice(0, 3)} ${code.slice(3)}`;
    const verify = await call('POST', '/auth/email/verify', {
      body: { email, code: pasted, termsVersion: TERMS_VERSION },
    });
    expect(verify.res.status).toBe(200);
    const session = verify.body as AuthSessionDto;
    expect(session).toEqual({
      accessToken: expect.any(String),
      accessTokenExpiresAt: expect.any(String),
      refreshTokenExpiresAt: expect.any(String),
      isNewUser: true,
      user: {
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
      },
    });

    const cookie = refreshCookie(verify.res);
    expect(cookie?.value).toMatch(/^[\w-]{43}$/);
    expect(cookie?.attributes).toEqual(
      expect.arrayContaining(['Path=/api/auth', 'HttpOnly', 'Secure', 'SameSite=Strict']),
    );
    expect(cookie?.attributes.some((a) => a.startsWith('Expires='))).toBe(true);

    const me = await call('GET', '/me', { bearer: session.accessToken });
    expect(me.res.status).toBe(200);
    expect(me.body as MeDto).toEqual(session.user);

    // Refresh by cookie: a new cookie, a new access token.
    const refreshed = await call('POST', '/auth/refresh', { cookie: cookie?.value });
    expect(refreshed.res.status).toBe(200);
    const nextCookie = refreshCookie(refreshed.res);
    expect(nextCookie?.value).toMatch(/^[\w-]{43}$/);
    expect(nextCookie?.value).not.toBe(cookie?.value);
    expect((refreshed.body as AuthSessionDto).refreshToken).toBeUndefined();

    // A parallel tab sending the old cookie a moment later is told to retry, and its cookie is left alone.
    const raced = await call('POST', '/auth/refresh', { cookie: cookie?.value });
    expect(raced.res.status).toBe(401);
    expect((raced.body as AuthErrorDto).code).toBe('refresh_token_superseded');
    expect(refreshCookie(raced.res)).toBeUndefined();

    // Sign out clears the cookie and ends the session.
    const signOut = await call('POST', '/auth/sign-out', { cookie: nextCookie?.value });
    expect(signOut.res.status).toBe(204);
    expect(refreshCookie(signOut.res)?.value).toBe('');
    const after = await call('POST', '/auth/refresh', { cookie: nextCookie?.value });
    expect(after.res.status).toBe(401);
    expect((after.body as AuthErrorDto).code).toBe('refresh_token_invalid');
    expect(refreshCookie(after.res)?.value).toBe('');
  });

  it('signs in on a phone with Google, and signs the device out when an old token is reused', async () => {
    const email = newEmail();
    const idToken = await providers.googleToken({
      sub: `g-${randomUUID()}`,
      email,
      email_verified: true,
      name: 'Asha Rao',
    });
    const signIn = await call('POST', '/auth/google', {
      body: { idToken, termsVersion: TERMS_VERSION, tokenTransport: 'body' },
    });
    expect(signIn.res.status).toBe(200);
    expect(refreshCookie(signIn.res)).toBeUndefined();
    const first = signIn.body as AuthSessionDto;
    expect(first.user).toMatchObject({ email, displayName: 'Asha Rao' });
    expect(first.refreshToken).toMatch(/^[\w-]{43}$/);

    const second = (
      await call('POST', '/auth/refresh', { body: { refreshToken: first.refreshToken } })
    ).body as AuthSessionDto;
    expect(second.refreshToken).toMatch(/^[\w-]{43}$/);

    // Later, someone presents the first token again (say, a copy stolen from a backup).
    await db
      .update(authSessions)
      .set({ rotatedAt: sql`${authSessions.rotatedAt} - interval '1 minute'` })
      .where(eq(authSessions.refreshTokenHash, sha256(first.refreshToken as string)));
    const replay = await call('POST', '/auth/refresh', {
      body: { refreshToken: first.refreshToken },
    });
    expect(replay.res.status).toBe(401);
    expect((replay.body as AuthErrorDto).code).toBe('refresh_token_invalid');

    // The whole family is gone, including the newest token.
    const owner = await call('POST', '/auth/refresh', {
      body: { refreshToken: second.refreshToken },
    });
    expect(owner.res.status).toBe(401);
    expect((owner.body as AuthErrorDto).code).toBe('refresh_token_invalid');
  });

  it('signs in with Apple', async () => {
    const nonce = `nonce-${randomUUID()}`;
    const idToken = await providers.appleToken(
      { sub: `apple-${randomUUID()}`, email: newEmail(), email_verified: true },
      nonce,
    );
    const ok = await call('POST', '/auth/apple', {
      body: {
        idToken,
        nonce,
        displayName: 'Meera',
        termsVersion: TERMS_VERSION,
        tokenTransport: 'body',
      },
    });
    expect(ok.res.status).toBe(200);
    expect((ok.body as AuthSessionDto).user.displayName).toBe('Meera');

    const wrongNonce = await call('POST', '/auth/apple', {
      body: { idToken, nonce: 'not-the-nonce-the-app-used', termsVersion: TERMS_VERSION },
    });
    expect(wrongNonce.res.status).toBe(401);
    expect((wrongNonce.body as AuthErrorDto).code).toBe('id_token_invalid');
  });

  it('signs out everywhere, for a signed-in caller only', async () => {
    const email = newEmail();
    const session = (
      await call('POST', '/auth/email/verify', {
        body: {
          email,
          code: await emailCode(email),
          termsVersion: TERMS_VERSION,
          tokenTransport: 'body',
        },
      })
    ).body as AuthSessionDto;

    expect((await call('POST', '/auth/sign-out-everywhere')).res.status).toBe(401);
    const everywhere = await call('POST', '/auth/sign-out-everywhere', {
      bearer: session.accessToken,
    });
    expect(everywhere.res.status).toBe(204);
    const refresh = await call('POST', '/auth/refresh', {
      body: { refreshToken: session.refreshToken },
    });
    expect(refresh.res.status).toBe(401);
  });

  it('needs an access token for /me', async () => {
    const none = await call('GET', '/me');
    expect(none.res.status).toBe(401);
    expect((none.body as AuthErrorDto).code).toBe('access_token_invalid');
    expect((await call('GET', '/me', { bearer: 'forged.token.value' })).res.status).toBe(401);
  });

  it('explains a wrong code, a bad address and a missing refresh token', async () => {
    const email = newEmail();
    const code = await emailCode(email);
    const wrong = await call('POST', '/auth/email/verify', {
      body: { email, code: code === '000000' ? '111111' : '000000', termsVersion: TERMS_VERSION },
    });
    expect(wrong.res.status).toBe(400);
    expect(wrong.body as AuthErrorDto).toMatchObject({ code: 'code_wrong', attemptsLeft: 4 });

    const badEmail = await call('POST', '/auth/email/start', { body: { email: 'not-an-email' } });
    expect(badEmail.res.status).toBe(400);

    const noToken = await call('POST', '/auth/refresh');
    expect(noToken.res.status).toBe(401);
    expect((noToken.body as AuthErrorDto).code).toBe('refresh_token_invalid');
  });

  it('answers 429 with Retry-After when codes are asked for too fast', async () => {
    const email = newEmail();
    await emailCode(email);
    const again = await call('POST', '/auth/email/start', { body: { email } });
    expect(again.res.status).toBe(429);
    const body = again.body as RateLimitedErrorDto;
    expect(body.code).toBe('rate_limited');
    expect(body.retryAfterSeconds).toBeGreaterThan(0);
    expect(again.res.headers.get('retry-after')).toBe(String(body.retryAfterSeconds));

    // The emailed codes are stored only as hashes.
    const stored = await db.select().from(otpChallenges);
    expect(JSON.stringify(stored)).not.toContain(email);
  });

  it('edits the profile and verifies a phone, then shows both on /me (AUTH-03, AUTH-08)', async () => {
    const email = newEmail();
    const signIn = await call('POST', '/auth/email/verify', {
      body: { email, code: await emailCode(email), termsVersion: TERMS_VERSION },
    });
    const bearer = (signIn.body as AuthSessionDto).accessToken;
    const localities = (await call('GET', '/cities/pune/localities')).body as LocalityDto[];
    const baner = localities.find((l) => l.slug === 'baner');

    const invalid = await call('PUT', '/me/profile', {
      bearer,
      body: { displayName: ' ', homeLocalityId: null, inCitySince: '2024-06', bornHere: false },
    });
    expect(invalid.res.status).toBe(400);
    expect((invalid.body as ValidationErrorDto).issues.map((i) => i.path)).toEqual([
      'displayName',
      'homeLocalityId',
    ]);

    const saved = await call('PUT', '/me/profile', {
      bearer,
      body: {
        displayName: 'Asha  Rao',
        homeLocalityId: baner?.id,
        inCitySince: '2024-06',
        bornHere: false,
      },
    });
    expect(saved.res.status).toBe(200);
    expect(saved.body as MeDto).toMatchObject({
      displayName: 'Asha Rao',
      homeArea: { city: { slug: 'pune' }, locality: { slug: 'baner' } },
      inCitySince: '2024-06',
    });

    const start = await call('POST', '/me/phone/start', { bearer, body: { phone: '98765 43210' } });
    expect(start.res.status).toBe(202);
    expect(start.body as CodeSentDto).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 45 });
    const verify = await call('POST', '/me/phone/verify', {
      bearer,
      body: { phone: '+91 98765 43210', code: whatsapp.lastCode('+919876543210') },
    });
    expect(verify.res.status).toBe(200);
    expect((verify.body as MeDto).phone?.masked).toBe('+91 ••••• •3210');

    const me = await call('GET', '/me', { bearer });
    expect(me.body).toEqual(verify.body);

    const noToken = await call('POST', '/me/phone/start', { body: { phone: '9876543210' } });
    expect(noToken.res.status).toBe(401);
    const foreign = await call('POST', '/me/phone/start', {
      bearer,
      body: { phone: '+1 415 555 0100' },
    });
    expect(foreign.res.status).toBe(400);
  });

  it('refuses a second account the same phone with 409 phone_taken', async () => {
    const phone = '+919812345678';
    const verifyAs = async () => {
      const email = newEmail();
      const signIn = await call('POST', '/auth/email/verify', {
        body: { email, code: await emailCode(email), termsVersion: TERMS_VERSION },
      });
      const bearer = (signIn.body as AuthSessionDto).accessToken;
      await db
        .update(otpChallenges)
        .set({ createdAt: sql`${otpChallenges.createdAt} - interval '2 minutes'` });
      await call('POST', '/me/phone/start', { bearer, body: { phone } });
      return call('POST', '/me/phone/verify', {
        bearer,
        body: { phone, code: whatsapp.lastCode(phone) },
      });
    };
    expect((await verifyAs()).res.status).toBe(200);
    const second = await verifyAs();
    expect(second.res.status).toBe(409);
    expect((second.body as AuthErrorDto).code).toBe('phone_taken');
  });
});
