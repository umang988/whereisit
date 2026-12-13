import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  ApiErrorDto,
  AuthSessionDto,
  LocalityDto,
  MediaDto,
  MediaUploadDto,
  MeDto,
  RateLimitedErrorDto,
  RequestDto,
  RequestPageDto,
  ValidationErrorDto,
} from '@whereisit/shared-models';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { inject } from 'vitest';
import { AppModule } from '../app/app.module';
import { configureApp } from '../app/configure-app';
import { validateEnv } from '../config/env';
import { EmailSender } from '../email/email';
import { RecordingEmailSender } from '../test/recording-email-sender';

const TERMS_VERSION = '2026-12-13';

describe('Requests and media over HTTP', () => {
  let app: INestApplication;
  let origin: string;
  let mail: RecordingEmailSender;
  let mediaDir: string;
  let baner: LocalityDto;

  beforeAll(async () => {
    mail = new RecordingEmailSender();
    mediaDir = await mkdtemp(join(tmpdir(), 'wi-media-http-'));
    const env = validateEnv({
      NODE_ENV: 'test',
      DATABASE_URL: inject('databaseUrl'),
      DB_POOL_MAX: '1',
      MEDIA_LOCAL_DIR: mediaDir,
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] })
      .overrideProvider(EmailSender)
      .useValue(mail)
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app, env);
    await app.listen(0);
    const { port } = app.getHttpServer().address() as AddressInfo;
    origin = `http://127.0.0.1:${port}`;
    const localities = (await call('GET', '/cities/pune/localities')).body as LocalityDto[];
    baner = localities.find((l) => l.slug === 'baner') as LocalityDto;
  });

  afterAll(async () => {
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  async function call(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    options: { body?: unknown; bearer?: string } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.body !== undefined) headers['content-type'] = 'application/json';
    if (options.bearer) headers['authorization'] = `Bearer ${options.bearer}`;
    const res = await fetch(`${origin}/api${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await res.text();
    return { res, body: (text ? JSON.parse(text) : undefined) as unknown };
  }

  /** A new person with a name, signed in on the web. */
  async function signIn(displayName = 'Neha Joshi'): Promise<string> {
    const email = `ask-${randomUUID()}@example.com`;
    await call('POST', '/auth/email/start', { body: { email } });
    const session = (
      await call('POST', '/auth/email/verify', {
        body: { email, code: mail.lastCode(email), termsVersion: TERMS_VERSION },
      })
    ).body as AuthSessionDto;
    await call('PUT', '/me/profile', {
      bearer: session.accessToken,
      body: { displayName, homeLocalityId: baner.id, inCitySince: '2026-10', bornHere: false },
    });
    return session.accessToken;
  }

  /** A phone photo with its location in the EXIF, as a camera app saves it. */
  function phonePhoto(): Promise<Buffer> {
    return sharp({ create: { width: 1200, height: 900, channels: 3, background: '#a63' } })
      .jpeg()
      .withExifMerge({
        IFD0: { Make: 'TestPhone' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '18/1 33/1 3240/100' },
      })
      .toBuffer();
  }

  /** Does what the app does: ask for an upload, PUT the file to the signed URL, complete. */
  async function uploadPhoto(bearer: string, purpose: 'request_photo' | 'avatar' = 'request_photo') {
    const file = await phonePhoto();
    const created = await call('POST', '/media/uploads', {
      bearer,
      body: { purpose, contentType: 'image/jpeg', byteSize: file.length },
    });
    expect(created.res.status).toBe(201);
    const ticket = created.body as MediaUploadDto;
    const put = await fetch(`${origin}${ticket.url}`, {
      method: 'PUT',
      headers: ticket.headers,
      body: new Uint8Array(file),
    });
    expect(put.status).toBe(200);
    const completed = await call('POST', `/media/${ticket.mediaId}/complete`, { bearer });
    expect(completed.res.status).toBe(200);
    return { ticket, file, media: completed.body as MediaDto };
  }

  it('posts a request with a photo, and anyone sees it in the locality (S05 done-when)', async () => {
    const bearer = await signIn();
    const { media } = await uploadPhoto(bearer);
    expect(media).toMatchObject({ width: 1200, height: 900 });

    // The published photo has no metadata, and caches.
    const image = await fetch(`${origin}${media.url}`);
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/webp');
    expect(image.headers.get('cache-control')).toContain('immutable');
    const published = await sharp(Buffer.from(await image.arrayBuffer())).metadata();
    expect(published.exif).toBeUndefined();

    const draft = {
      clientRef: randomUUID(),
      title: '  Tailor who can alter a blazer   by Friday ',
      body: 'Navy wool blazer, sleeves 2 cm shorter.',
      localityId: baner.id,
      urgency: 'this_week',
      budgetInr: 600,
      photoId: media.id,
    };
    const posted = await call('POST', '/requests', { bearer, body: draft });
    expect(posted.res.status).toBe(201);
    const request = posted.body as RequestDto;
    expect(request).toMatchObject({
      title: 'Tailor who can alter a blazer by Friday',
      category: { slug: 'tailoring' },
      area: { locality: { slug: 'baner' }, city: { slug: 'pune' } },
      photo: media,
      author: { displayName: 'Neha Joshi', homeCity: 'Pune', inCitySince: '2026-10' },
    });
    // Nothing internal or personal leaves the API.
    for (const field of ['location', 'flags', 'clientRef', 'authorId', 'cityId']) {
      expect(request).not.toHaveProperty(field);
    }
    expect(JSON.stringify(request)).not.toContain('@example.com');

    // A retry from the same draft (the answer was lost) answers 200 with the same request.
    const retried = await call('POST', '/requests', { bearer, body: draft });
    expect(retried.res.status).toBe(200);
    expect((retried.body as RequestDto).id).toBe(request.id);

    // Without an account: the locality's list, newest first, and the request itself.
    const list = await call('GET', `/requests?localityId=${baner.id}&limit=5`);
    expect(list.res.status).toBe(200);
    expect((list.body as RequestPageDto).items[0]).toEqual(request);
    const detail = await call('GET', `/requests/${request.id}`);
    expect(detail.body).toEqual(request);
  });

  it('refuses an upload that does not match its signature', async () => {
    const bearer = await signIn();
    const file = await phonePhoto();
    const ticket = (
      await call('POST', '/media/uploads', {
        bearer,
        body: { purpose: 'request_photo', contentType: 'image/jpeg', byteSize: file.length },
      })
    ).body as MediaUploadDto;

    const wrongType = await fetch(`${origin}${ticket.url}`, {
      method: 'PUT',
      headers: { 'content-type': 'image/png' },
      body: new Uint8Array(file),
    });
    expect(wrongType.status).toBe(403);
    const tampered = await fetch(`${origin}${ticket.url.replace(/size=\d+/, 'size=99999999')}`, {
      method: 'PUT',
      headers: ticket.headers,
      body: new Uint8Array(file),
    });
    expect(tampered.status).toBe(403);
    const tooBig = await fetch(`${origin}${ticket.url}`, {
      method: 'PUT',
      headers: ticket.headers,
      body: new Uint8Array(Buffer.concat([file, Buffer.alloc(10)])),
    });
    expect(tooBig.status).toBe(400);

    const early = await call('POST', `/media/${ticket.mediaId}/complete`, { bearer });
    expect(early.res.status).toBe(409);
    expect((early.body as ApiErrorDto).code).toBe('upload_missing');
  });

  it('needs an account to upload or post, but not to read', async () => {
    expect((await call('POST', '/media/uploads', { body: {} })).res.status).toBe(401);
    expect((await call('POST', '/requests', { body: {} })).res.status).toBe(401);
    expect((await call('GET', `/requests?localityId=${baner.id}`)).res.status).toBe(200);
    expect((await call('GET', `/requests/${randomUUID()}`)).res.status).toBe(404);
    expect((await call('GET', '/requests/not-an-id')).res.status).toBe(400);
    expect((await call('GET', '/requests')).res.status).toBe(400);
  });

  it('explains what is wrong with a request', async () => {
    const bearer = await signIn();
    const invalid = await call('POST', '/requests', {
      bearer,
      body: { clientRef: randomUUID(), title: 'Short', localityId: baner.id, urgency: 'soon' },
    });
    expect(invalid.res.status).toBe(400);
    expect((invalid.body as ValidationErrorDto).issues.map((i) => i.path)).toEqual([
      'title',
      'urgency',
    ]);

    const rude = await call('POST', '/requests', {
      bearer,
      body: {
        clientRef: randomUUID(),
        title: 'Need a fucking plumber now',
        localityId: baner.id,
        urgency: 'today',
      },
    });
    expect(rude.res.status).toBe(400);
    expect(rude.body).toMatchObject({ code: 'content_not_allowed', issues: [{ path: 'title' }] });
  });

  it('answers 429 with Retry-After after 5 requests in an hour (ASK-04)', async () => {
    const bearer = await signIn();
    const post = () =>
      call('POST', '/requests', {
        bearer,
        body: {
          clientRef: randomUUID(),
          title: 'Good dhobi for ironing shirts',
          localityId: baner.id,
          urgency: 'whenever',
        },
      });
    for (let i = 0; i < 5; i++) expect((await post()).res.status).toBe(201);
    const limited = await post();
    expect(limited.res.status).toBe(429);
    const body = limited.body as RateLimitedErrorDto;
    expect(body.code).toBe('rate_limited');
    expect(limited.res.headers.get('retry-after')).toBe(String(body.retryAfterSeconds));
  });

  it('sets, replaces and removes the profile photo (AUTH-03)', async () => {
    const bearer = await signIn('Arjun');
    const first = (await uploadPhoto(bearer, 'avatar')).media;
    const set = await call('PUT', '/me/photo', { bearer, body: { mediaId: first.id } });
    expect(set.res.status).toBe(200);
    expect((set.body as MeDto).photoUrl).toBe(first.url);
    expect(first).toMatchObject({ width: 512, height: 512 });

    const second = (await uploadPhoto(bearer, 'avatar')).media;
    await call('PUT', '/me/photo', { bearer, body: { mediaId: second.id } });
    expect((await fetch(`${origin}${first.url}`)).status).toBe(404);

    const removed = await call('DELETE', '/me/photo', { bearer });
    expect((removed.body as MeDto).photoUrl).toBeNull();
    expect((await fetch(`${origin}${second.url}`)).status).toBe(404);

    const requestPhoto = (await uploadPhoto(bearer)).media;
    const wrongKind = await call('PUT', '/me/photo', { bearer, body: { mediaId: requestPhoto.id } });
    expect(wrongKind.res.status).toBe(400);
  });
});
