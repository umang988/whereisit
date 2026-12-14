import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  ApiErrorDto,
  AuthSessionDto,
  CategoryDto,
  GeoSearchResultDto,
  LatLng,
  LocalityDto,
  PlaceDto,
  PlacePageDto,
  PossibleDuplicateErrorDto,
  SimilarPlaceDto,
} from '@whereisit/shared-models';
import { randomInt, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { inject } from 'vitest';
import { AppModule } from '../app/app.module';
import { configureApp } from '../app/configure-app';
import { validateEnv } from '../config/env';
import { EmailSender } from '../email/email';
import { RecordingEmailSender } from '../test/recording-email-sender';
import { RecordingWhatsAppSender } from '../test/recording-whatsapp-sender';
import { WhatsAppSender } from '../whatsapp/whatsapp';

const TERMS_VERSION = '2026-12-13';

describe('Places and map search over HTTP', () => {
  let app: INestApplication;
  let origin: string;
  let mail: RecordingEmailSender;
  let whatsapp: RecordingWhatsAppSender;
  let baner: LocalityDto;
  let tailoring: CategoryDto;

  beforeAll(async () => {
    mail = new RecordingEmailSender();
    whatsapp = new RecordingWhatsAppSender();
    const env = validateEnv({ NODE_ENV: 'test', DATABASE_URL: inject('databaseUrl'), DB_POOL_MAX: '1' });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] })
      .overrideProvider(EmailSender)
      .useValue(mail)
      .overrideProvider(WhatsAppSender)
      .useValue(whatsapp)
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app, env);
    await app.listen(0);
    const { port } = app.getHttpServer().address() as AddressInfo;
    origin = `http://127.0.0.1:${port}`;
    const localities = (await call('GET', '/cities/pune/localities')).body as LocalityDto[];
    baner = localities.find((l) => l.slug === 'baner') as LocalityDto;
    const categories = (await call('GET', '/categories')).body as CategoryDto[];
    tailoring = categories.find((c) => c.slug === 'tailoring') as CategoryDto;
  });

  afterAll(() => app.close());

  async function call(
    method: 'GET' | 'POST' | 'PUT',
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

  async function signIn(): Promise<string> {
    const email = `places-${randomUUID()}@example.com`;
    await call('POST', '/auth/email/start', { body: { email } });
    const session = (
      await call('POST', '/auth/email/verify', {
        body: { email, code: mail.lastCode(email), termsVersion: TERMS_VERSION },
      })
    ).body as AuthSessionDto;
    return session.accessToken;
  }

  async function verifyPhone(token: string): Promise<void> {
    const phone = `+919${randomInt(100_000_000, 999_999_999)}`;
    await call('POST', '/me/phone/start', { bearer: token, body: { phone } });
    const verified = await call('POST', '/me/phone/verify', {
      bearer: token,
      body: { phone, code: whatsapp.lastCode(phone) },
    });
    expect(verified.res.status).toBe(200);
  }

  /** North of Baner's centre, away from the service spec's spots. */
  const pin = (east = 0): LatLng => ({
    lat: baner.centroid.lat + 900 / 111_320,
    lng: baner.centroid.lng + east / 105_500,
  });

  const form = (change: Record<string, unknown> = {}) => ({
    clientRef: randomUUID(),
    name: 'Deshpande Tailors',
    categoryId: tailoring.id,
    location: pin(),
    phone: '020 2567 8901',
    ...change,
  });

  it('adds a place for someone with a verified phone, and anyone can read it', async () => {
    const anonymous = await call('POST', '/places', { body: form() });
    expect(anonymous.res.status).toBe(401);

    const token = await signIn();
    const noPhone = await call('POST', '/places', { bearer: token, body: form() });
    expect(noPhone.res.status).toBe(403);
    expect((noPhone.body as ApiErrorDto).code).toBe('phone_required');

    await verifyPhone(token);
    const sent = form({ hours: { opens: '10:00', closes: '20:00', closedDays: ['sun'] } });
    const added = await call('POST', '/places', { bearer: token, body: sent });
    expect(added.res.status).toBe(201);
    const place = added.body as PlaceDto;
    expect(place).toMatchObject({
      name: 'Deshpande Tailors',
      phone: '+912025678901',
      hours: { opens: '10:00', closes: '20:00', closedDays: ['sun'] },
      area: { locality: { slug: 'baner' } },
    });
    expect(place).not.toHaveProperty('createdBy');

    // A retry of the same form answers 200 with the same place.
    const retried = await call('POST', '/places', { bearer: token, body: sent });
    expect(retried.res.status).toBe(200);
    expect((retried.body as PlaceDto).id).toBe(place.id);

    const read = await call('GET', `/places/${place.id}`);
    expect(read.res.status).toBe(200);
    expect(read.body).toEqual(place);

    const listed = (await call('GET', `/places?localityId=${baner.id}&limit=50`)).body as PlacePageDto;
    expect(listed.items.map((p) => p.id)).toContain(place.id);

    expect((await call('GET', `/places/${randomUUID()}`)).res.status).toBe(404);
    expect((await call('GET', '/places/not-an-id')).res.status).toBe(400);
  });

  it('offers similar places nearby before anyone signs in, and refuses the duplicate with them', async () => {
    const token = await signIn();
    await verifyPhone(token);
    const first = (await call('POST', '/places', { bearer: token, body: form({ name: 'Kamat Opticals', location: pin(300) }) }))
      .body as PlaceDto;

    const near = pin(340);
    const similar = await call(
      'GET',
      `/places/similar?name=${encodeURIComponent('Kamath Optical')}&lat=${near.lat}&lng=${near.lng}`,
    );
    expect(similar.res.status).toBe(200);
    expect((similar.body as SimilarPlaceDto[]).map((p) => p.id)).toEqual([first.id]);

    const duplicate = await call('POST', '/places', {
      bearer: token,
      body: form({ name: 'Kamath Optical', location: near }),
    });
    expect(duplicate.res.status).toBe(409);
    const refusal = duplicate.body as PossibleDuplicateErrorDto;
    expect(refusal.code).toBe('possible_duplicate');
    expect(refusal.candidates.map((p) => p.id)).toEqual([first.id]);
    expect(refusal.candidates[0].distanceMeters).toBeGreaterThan(30);
  });

  it('searches the map by area name', async () => {
    const found = await call('GET', `/geo/search?q=${encodeURIComponent('Shop 4, Baner Road')}&citySlug=pune`);
    expect(found.res.status).toBe(200);
    expect(found.body as GeoSearchResultDto[]).toEqual([
      { label: 'Baner', detail: 'Pune', point: baner.centroid },
    ]);

    const prefix = (await call('GET', '/geo/search?q=kor&citySlug=pune')).body as GeoSearchResultDto[];
    expect(prefix.map((r) => r.label)).toEqual(['Koregaon Park']);

    expect((await call('GET', '/geo/search?q=Baner&citySlug=atlantis')).res.status).toBe(404);
    expect((await call('GET', '/geo/search?q=B&citySlug=pune')).res.status).toBe(400);
  });
});
