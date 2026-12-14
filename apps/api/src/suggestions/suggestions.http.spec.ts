import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  ApiErrorDto,
  AuthSessionDto,
  CategoryDto,
  FeedPageDto,
  LocalityDto,
  NearbyPlaceDto,
  PlaceDto,
  PlaceQuoteDto,
  RequestDto,
  SuggestionDto,
  SuggestionVoteDto,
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

describe('Suggestions, helpful votes and the feed over HTTP', () => {
  let app: INestApplication;
  let origin: string;
  let mail: RecordingEmailSender;
  let whatsapp: RecordingWhatsAppSender;
  let wakad: LocalityDto;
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
    // Wakad, away from the other specs' requests and places.
    wakad = localities.find((l) => l.slug === 'wakad') as LocalityDto;
    const categories = (await call('GET', '/categories')).body as CategoryDto[];
    tailoring = categories.find((c) => c.slug === 'tailoring') as CategoryDto;
  });

  afterAll(() => app.close());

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

  /** Signs a new person in, names them, and verifies a phone unless told not to. */
  async function person(name: string, { phone = true } = {}): Promise<string> {
    const email = `suggest-${randomUUID()}@example.com`;
    await call('POST', '/auth/email/start', { body: { email } });
    const session = (
      await call('POST', '/auth/email/verify', {
        body: { email, code: mail.lastCode(email), termsVersion: TERMS_VERSION },
      })
    ).body as AuthSessionDto;
    const token = session.accessToken;
    await call('PUT', '/me/profile', {
      bearer: token,
      body: { displayName: name, homeLocalityId: wakad.id, inCitySince: '2015-06', bornHere: false },
    });
    if (phone) {
      const number = `+919${randomInt(100_000_000, 999_999_999)}`;
      await call('POST', '/me/phone/start', { bearer: token, body: { phone: number } });
      await call('POST', '/me/phone/verify', {
        bearer: token,
        body: { phone: number, code: whatsapp.lastCode(number) },
      });
    }
    return token;
  }

  it('posts a suggestion, lists it ranked with its trust line, and counts helpful votes', async () => {
    const asker = await person('Neha Joshi', { phone: false });
    const posted = await call('POST', '/requests', {
      bearer: asker,
      body: {
        clientRef: randomUUID(),
        title: 'Tailor who can alter a blazer by Friday',
        categoryId: tailoring.id,
        localityId: wakad.id,
        urgency: 'this_week',
      },
    });
    expect(posted.res.status).toBe(201);
    const request = posted.body as RequestDto;
    expect(request.suggestionsCount).toBe(0);

    // Anyone sees the feed and the empty list.
    const feed = (await call('GET', `/feed?localityId=${wakad.id}`)).body as FeedPageDto;
    expect(feed.items.find((item) => item.id === request.id)).toMatchObject({
      suggestionsCount: 0,
      distanceMeters: 0,
    });
    expect((await call('GET', `/requests/${request.id}/suggestions`)).body).toEqual([]);

    // A helper adds the place, finds it by name, and suggests it.
    const helper = await person('Arjun Kale');
    const place = (
      await call('POST', '/places', {
        bearer: helper,
        body: {
          clientRef: randomUUID(),
          name: 'Wakad Fashion Tailors',
          categoryId: tailoring.id,
          location: wakad.centroid,
          phone: '98765 43210',
        },
      })
    ).body as PlaceDto;
    const search = await call(
      'GET',
      `/places/search?q=wakad+fash&lat=${wakad.centroid.lat}&lng=${wakad.centroid.lng}`,
    );
    expect(search.res.status).toBe(200);
    expect((search.body as NearbyPlaceDto[])[0]).toMatchObject({ id: place.id, distanceMeters: 0 });

    const draft = {
      clientRef: randomUUID(),
      body: 'Did my suit in 2 days at a fair price. Ask for Ravi.',
      placeId: place.id,
      knowledgeSource: 'regular',
      affiliation: 'none',
    };
    const anonymous = await call('POST', `/requests/${request.id}/suggestions`, { body: draft });
    expect(anonymous.res.status).toBe(401);
    const noPhone = await call('POST', `/requests/${request.id}/suggestions`, {
      bearer: await person('Meera Patil', { phone: false }),
      body: draft,
    });
    expect(noPhone.res.status).toBe(403);
    expect((noPhone.body as ApiErrorDto).code).toBe('phone_required');

    const created = await call('POST', `/requests/${request.id}/suggestions`, { bearer: helper, body: draft });
    expect(created.res.status).toBe(201);
    const suggestion = created.body as SuggestionDto;
    expect(suggestion).toMatchObject({
      place: { id: place.id, phone: '+919876543210' },
      knowledgeSource: 'regular',
      affiliation: 'none',
      author: { displayName: 'Arjun Kale', inCitySince: '2015-06' },
      trust: { distance: 'same_area', confirmedSuggestions: 0 },
    });
    // No coordinates of people, and nothing that says where the suggester lives beyond the band.
    expect(suggestion.author).not.toHaveProperty('homeArea');
    expect(JSON.stringify(suggestion)).not.toContain(wakad.id);

    const retried = await call('POST', `/requests/${request.id}/suggestions`, { bearer: helper, body: draft });
    expect(retried.res.status).toBe(200);
    expect((retried.body as SuggestionDto).id).toBe(suggestion.id);

    // The request is answered now, and the feed says so.
    expect(((await call('GET', `/requests/${request.id}`)).body as RequestDto).suggestionsCount).toBe(1);

    // A neighbour marks it helpful; signed in, they see their mark, others don't.
    const neighbour = await person('Sunil Rao');
    const vote = await call('PUT', `/suggestions/${suggestion.id}/vote`, { bearer: neighbour });
    expect(vote.res.status).toBe(200);
    expect(vote.body as SuggestionVoteDto).toEqual({ helpfulCount: 1, helpfulByViewer: true });
    const theirs = (await call('GET', `/requests/${request.id}/suggestions`, { bearer: neighbour }))
      .body as SuggestionDto[];
    expect(theirs[0]).toMatchObject({ id: suggestion.id, helpfulCount: 1, helpfulByViewer: true });
    const public_ = (await call('GET', `/requests/${request.id}/suggestions`)).body as SuggestionDto[];
    expect(public_[0]).toMatchObject({ helpfulCount: 1, helpfulByViewer: false });
    // An expired or broken token on a public read is the same as none.
    const broken = await call('GET', `/requests/${request.id}/suggestions`, { bearer: 'not-a-token' });
    expect(broken.res.status).toBe(200);

    const own = await call('PUT', `/suggestions/${suggestion.id}/vote`, { bearer: helper });
    expect(own.res.status).toBe(403);
    expect((own.body as ApiErrorDto).code).toBe('own_suggestion');
    const undone = await call('DELETE', `/suggestions/${suggestion.id}/vote`, { bearer: neighbour });
    expect(undone.body as SuggestionVoteDto).toEqual({ helpfulCount: 0, helpfulByViewer: false });

    // Someone else suggesting the same place is pointed at the first; the place page quotes it.
    const again = await call('POST', `/requests/${request.id}/suggestions`, {
      bearer: await person('Kiran Desai'),
      body: { ...draft, clientRef: randomUUID() },
    });
    expect(again.res.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'already_suggested', suggestionId: suggestion.id });
    const quotes = (await call('GET', `/places/${place.id}/suggestions`)).body as PlaceQuoteDto[];
    expect(quotes.map((q) => q.body)).toEqual([draft.body]);
  });

  it('checks what it is sent', async () => {
    const token = await person('Ravi Shah');
    const badId = await call('GET', '/requests/not-an-id/suggestions');
    expect(badId.res.status).toBe(400);
    const noWay = await call('POST', `/requests/${randomUUID()}/suggestions`, {
      bearer: token,
      body: { clientRef: randomUUID(), body: 'Go to the market on the main road.', affiliation: 'none' },
    });
    expect(noWay.res.status).toBe(400);
    const missing = await call('POST', `/requests/${randomUUID()}/suggestions`, {
      bearer: token,
      body: {
        clientRef: randomUUID(),
        body: 'Go to the market on the main road.',
        knowledgeSource: 'once',
        affiliation: 'none',
      },
    });
    expect(missing.res.status).toBe(404);
    const noQuery = await call('GET', `/places/search?lat=${wakad.centroid.lat}&lng=${wakad.centroid.lng}`);
    expect(noQuery.res.status).toBe(400);
    const farFeed = await call('GET', `/feed?localityId=${wakad.id}&radiusKm=100`);
    expect(farFeed.res.status).toBe(400);
  });
});
