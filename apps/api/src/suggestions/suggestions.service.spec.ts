import { HttpException, NotFoundException } from '@nestjs/common';
import type {
  AlreadySuggestedErrorDto,
  CategoryDto,
  LatLng,
  LocalityDto,
  ValidationErrorDto,
} from '@whereisit/shared-models';
import { eq } from 'drizzle-orm';
import { randomInt, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { inject } from 'vitest';
import { CatalogService } from '../catalog/catalog.service';
import { TooManyRequestsException } from '../common/rate-limit';
import { validateEnv } from '../config/env';
import type { Database } from '../db/database';
import { places, requests, suggestions, users } from '../db/schema';
import { GeoService } from '../geo/geo.service';
import { PlacesService } from '../places/places.service';
import { RequestsService } from '../requests/requests.service';
import { testMediaService } from '../test/test-media';
import { connectTestDatabase } from '../test/test-database';
import { UsersService } from '../users/users.service';
import { type NewSuggestion, SUGGESTIONS_PER_HOUR, SuggestionsService } from './suggestions.service';

/** Any refusal: a code, sometimes the fields at fault, or the suggestion already there. */
interface ErrorBody {
  statusCode: number;
  code?: string;
  issues?: ValidationErrorDto['issues'];
  suggestionId?: AlreadySuggestedErrorDto['suggestionId'];
}

function body(error: unknown): ErrorBody {
  return (error as HttpException).getResponse() as ErrorBody;
}

async function failure(promise: Promise<unknown>): Promise<ErrorBody> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpException);
  return body(error);
}

/** A point `east` and `north` metres from `from`. */
function near(from: LatLng, east: number, north = 0): LatLng {
  const metresPerDegree = 111_320;
  return {
    lat: from.lat + north / metresPerDegree,
    lng: from.lng + east / (metresPerDegree * Math.cos((from.lat * Math.PI) / 180)),
  };
}

describe('SuggestionsService (database)', () => {
  let pool: Pool;
  let db: Database;
  let usersService: UsersService;
  let requestsService: RequestsService;
  let placesService: PlacesService;
  let service: SuggestionsService;
  let localities: Record<'baner' | 'aundh' | 'hinjewadi', LocalityDto>;
  let tailoring: CategoryDto;
  let placeCount = 0;

  beforeAll(async () => {
    ({ pool, db } = connectTestDatabase());
    const env = validateEnv({ NODE_ENV: 'test', DATABASE_URL: inject('databaseUrl') });
    const geo = new GeoService(db);
    const catalog = new CatalogService(db);
    const media = testMediaService(db);
    usersService = new UsersService(db, env, geo, media);
    requestsService = new RequestsService(db, usersService, geo, catalog, media);
    placesService = new PlacesService(db, env, geo, catalog, media);
    service = new SuggestionsService(db, usersService, requestsService, placesService, geo);
    const all = await geo.listLocalities('pune');
    const find = (slug: string) => {
      const found = all.find((l) => l.slug === slug);
      if (!found) throw new Error(`Seed has no ${slug}`);
      return found;
    };
    localities = { baner: find('baner'), aundh: find('aundh'), hinjewadi: find('hinjewadi') };
    tailoring = (await catalog.listActiveCategories()).find((c) => c.slug === 'tailoring') as CategoryDto;
  });

  afterAll(() => pool.end());

  interface PersonOptions {
    name?: string | null;
    home?: LocalityDto | null;
    daysOld?: number;
  }

  /** Someone with a verified phone, a name, a home area and time in Pune. */
  async function person({ name = 'Arjun Kale', home = localities.baner, daysOld = 30 }: PersonOptions = {}) {
    const user = await usersService.create({ email: null, displayName: name, termsVersion: '2026-12-13' });
    if (home) {
      await usersService.updateProfile(user.id, {
        displayName: name ?? 'unused',
        homeLocalityId: home.id,
        inCitySince: '2017-03',
        bornHere: false,
      });
    }
    if (name === null) await db.update(users).set({ displayName: null }).where(eq(users.id, user.id));
    await usersService.setVerifiedPhone(user.id, `+919${randomInt(100_000_000, 999_999_999)}`);
    await db
      .update(users)
      .set({ createdAt: new Date(Date.now() - daysOld * 86_400_000) })
      .where(eq(users.id, user.id));
    return user;
  }

  /** A fresh request in Baner from a fresh asker, so no test runs into the asker's limit. */
  async function newRequest() {
    const asker = await person({ name: 'Neha Joshi' });
    const { request } = await requestsService.create(asker.id, {
      clientRef: randomUUID(),
      title: 'Tailor who can alter a blazer by Friday',
      body: null,
      categoryId: tailoring.id,
      localityId: localities.baner.id,
      urgency: 'this_week',
      budgetInr: null,
      photoId: null,
    });
    return { request, asker };
  }

  /** A place in its own spot, 150 m from the last, so the duplicate check never fires. */
  async function newPlace(name = `Zeta Tailors ${++placeCount}`) {
    const creator = await person();
    const { place } = await placesService.create(creator.id, {
      clientRef: randomUUID(),
      name,
      categoryId: tailoring.id,
      location: near(localities.baner.centroid, -900 + placeCount * 150, -1000),
      addressText: null,
      // Parsed input, as the controller's schema hands it over.
      phone: '+912025678901',
      hours: null,
      photoId: null,
      notDuplicateOf: [],
    });
    return place;
  }

  const draft = (change: Partial<NewSuggestion> = {}): NewSuggestion => ({
    clientRef: randomUUID(),
    body: 'Did my suit in 2 days at a fair price. Ask for Ravi.',
    placeId: null,
    knowledgeSource: 'regular',
    affiliation: 'none',
    ...change,
  });

  it('suggests a place with how they know and any connection, and the request counts it (ANS-01..03)', async () => {
    const { request } = await newRequest();
    const place = await newPlace();
    const suggester = await person({ name: 'Arjun Kale', home: localities.aundh });
    const { suggestion, created } = await service.create(
      suggester.id,
      request.id,
      draft({ placeId: place.id, knowledgeSource: 'once', affiliation: 'family_or_friend' }),
    );
    expect(created).toBe(true);
    expect(suggestion).toEqual({
      id: expect.any(String),
      requestId: request.id,
      body: 'Did my suit in 2 days at a fair price. Ask for Ravi.',
      place: {
        id: place.id,
        name: place.name,
        category: place.category,
        localityName: expect.any(String),
        location: place.location,
        photo: null,
        status: 'active',
        confirmationsCount: 0,
        phone: '+912025678901',
        distanceMeters: expect.any(Number),
      },
      knowledgeSource: 'once',
      affiliation: 'family_or_friend',
      author: expect.objectContaining({ id: suggester.id, displayName: 'Arjun Kale', inCitySince: '2017-03' }),
      // Aundh's centre is about 2.2 km from Baner's.
      trust: { distance: 'under_5km', confirmedSuggestions: 0 },
      helpfulCount: 0,
      helpfulByViewer: false,
      createdAt: expect.any(String),
    });
    // The place is about 1.4 km south-west of Baner's centre, rounded to 50 m.
    expect(suggestion.place?.distanceMeters).toBeGreaterThan(1_000);
    expect((suggestion.place?.distanceMeters ?? 0) % 50).toBe(0);

    const after = await requestsService.get(request.id);
    expect(after.suggestionsCount).toBe(1);
    expect(after.status).toBe('answered');
  });

  it('takes advice without a place, and a retry of the same draft returns the first', async () => {
    const { request } = await newRequest();
    const suggester = await person();
    const sent = draft({ body: 'Try the Sunday market on Baner Road, the tailors there are quick.' });
    const first = await service.create(suggester.id, request.id, sent);
    const again = await service.create(suggester.id, request.id, sent);
    expect(first.suggestion.place).toBeNull();
    expect(again).toEqual({ suggestion: first.suggestion, created: false });
    expect((await requestsService.get(request.id)).suggestionsCount).toBe(1);
  });

  it('says how far the suggester lives in bands, never more (REP-02)', async () => {
    const { request } = await newRequest();
    const sameArea = await person({ home: localities.baner });
    const farther = await person({ home: localities.hinjewadi });
    const nowhere = await person({ home: null });
    for (const who of [sameArea, farther, nowhere]) await service.create(who.id, request.id, draft());
    const list = await service.listForRequest(request.id, null);
    const band = (id: string) => list.find((s) => s.author.id === id)?.trust.distance;
    expect(band(sameArea.id)).toBe('same_area');
    // Hinjewadi's centre is about 6.2 km from Baner's.
    expect(band(farther.id)).toBe('under_10km');
    expect(band(nowhere.id)).toBeNull();
    expect(JSON.stringify(list)).not.toContain(localities.hinjewadi.id);
  });

  it('suggests a place once per request: a second suggestion of it is refused, naming the first', async () => {
    const { request } = await newRequest();
    const place = await newPlace();
    const first = await service.create((await person()).id, request.id, draft({ placeId: place.id }));
    const refused = await failure(service.create((await person()).id, request.id, draft({ placeId: place.id })));
    expect(refused).toMatchObject({ statusCode: 409, code: 'already_suggested', suggestionId: first.suggestion.id });

    // Another request can have it.
    const other = await newRequest();
    const elsewhere = await service.create((await person()).id, other.request.id, draft({ placeId: place.id }));
    expect(elsewhere.created).toBe(true);
  });

  it('refuses suggestions on your own request, on closed requests and on unknown ones', async () => {
    const { request, asker } = await newRequest();
    expect(await failure(service.create(asker.id, request.id, draft()))).toMatchObject({
      statusCode: 403,
      code: 'own_request',
    });

    await db.update(requests).set({ status: 'closed' }).where(eq(requests.id, request.id));
    expect(await failure(service.create((await person()).id, request.id, draft()))).toMatchObject({
      statusCode: 409,
      code: 'request_closed',
    });

    await expect(service.create((await person()).id, randomUUID(), draft())).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuses a place that is closed or not there', async () => {
    const { request } = await newRequest();
    const place = await newPlace();
    await db.update(places).set({ status: 'closed' }).where(eq(places.id, place.id));
    for (const placeId of [place.id, randomUUID()]) {
      const refused = await failure(service.create((await person()).id, request.id, draft({ placeId })));
      expect(refused).toMatchObject({ statusCode: 400, code: 'place_unavailable' });
      expect(refused.issues?.[0].path).toBe('placeId');
    }
  });

  it.each([
    ['a phone number', 'Call Ravi on 98765 43210, he is quick.'],
    ['a link', 'See their page at ravitailors.in for prices.'],
    ['an email', 'Write to ravi@example.com before going.'],
  ])('refuses %s in the text: contact details belong in the place', async (_, text) => {
    const { request } = await newRequest();
    const refused = await failure(service.create((await person()).id, request.id, draft({ body: text })));
    expect(refused).toMatchObject({ statusCode: 400, code: 'contact_details_not_allowed' });
    expect(refused.issues?.[0].path).toBe('body');
  });

  it('refuses profanity, and a suggester without a name', async () => {
    const { request } = await newRequest();
    expect(
      await failure(service.create((await person()).id, request.id, draft({ body: 'This tailor is a chutiya, avoid.' }))),
    ).toMatchObject({ statusCode: 400, code: 'content_not_allowed' });
    expect(await failure(service.create((await person({ name: null })).id, request.id, draft()))).toMatchObject({
      statusCode: 400,
      code: 'name_required',
    });
  });

  it('takes up to 3 suggestions from one person on one request', async () => {
    const { request } = await newRequest();
    const suggester = await person();
    for (let i = 0; i < 3; i++) await service.create(suggester.id, request.id, draft());
    expect(await failure(service.create(suggester.id, request.id, draft()))).toMatchObject({
      statusCode: 409,
      code: 'too_many_on_request',
    });
  });

  it(`takes ${SUGGESTIONS_PER_HOUR} suggestions an hour from one person`, async () => {
    const { request } = await newRequest();
    const busy = await person();
    // Earlier suggestions elsewhere, as if made in the last hour.
    const other = await newRequest();
    await db.insert(suggestions).values(
      Array.from({ length: SUGGESTIONS_PER_HOUR }, () => ({
        requestId: other.request.id,
        authorId: busy.id,
        clientRef: randomUUID(),
        body: 'An earlier suggestion.',
        knowledgeSource: 'regular' as const,
        affiliation: 'none' as const,
        // Removed, so the limit per request doesn't fire first.
        status: 'removed' as const,
      })),
    );
    const refused = await service.create(busy.id, request.id, draft()).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(TooManyRequestsException);
    expect((refused as TooManyRequestsException).retryAfterSeconds).toBeGreaterThan(3_000);
  });

  it('ranks by weighted helpful votes, ties to the newer; votes from new accounts count but weigh nothing (ANS-04)', async () => {
    const { request } = await newRequest();
    const oldest = await service.create((await person()).id, request.id, draft({ body: 'The oldest suggestion here.' }));
    const middle = await service.create((await person()).id, request.id, draft({ body: 'The middle suggestion here.' }));
    const newest = await service.create((await person()).id, request.id, draft({ body: 'The newest suggestion here.' }));

    // One vote from an established account on the middle one.
    await service.setHelpful((await person({ daysOld: 30 })).id, middle.suggestion.id, true);
    // Two votes from accounts under a week old on the oldest one.
    for (let i = 0; i < 2; i++) {
      await service.setHelpful((await person({ daysOld: 2 })).id, oldest.suggestion.id, true);
    }

    const list = await service.listForRequest(request.id, null);
    expect(list.map((s) => s.id)).toEqual([middle.suggestion.id, newest.suggestion.id, oldest.suggestion.id]);
    expect(list.map((s) => s.helpfulCount)).toEqual([1, 0, 2]);
  });

  it('marks helpful once per person, can take it back, and tells the viewer which they marked', async () => {
    const { request } = await newRequest();
    const author = await person();
    const { suggestion } = await service.create(author.id, request.id, draft());
    const voter = await person();

    expect(await service.setHelpful(voter.id, suggestion.id, true)).toEqual({ helpfulCount: 1, helpfulByViewer: true });
    expect(await service.setHelpful(voter.id, suggestion.id, true)).toEqual({ helpfulCount: 1, helpfulByViewer: true });
    expect((await service.listForRequest(request.id, voter.id))[0].helpfulByViewer).toBe(true);
    expect((await service.listForRequest(request.id, null))[0].helpfulByViewer).toBe(false);

    expect(await service.setHelpful(voter.id, suggestion.id, false)).toEqual({ helpfulCount: 0, helpfulByViewer: false });
    expect((await service.listForRequest(request.id, voter.id))[0]).toMatchObject({
      helpfulCount: 0,
      helpfulByViewer: false,
    });
  });

  it('refuses marking your own suggestion helpful, and unknown or removed suggestions', async () => {
    const { request } = await newRequest();
    const author = await person();
    const { suggestion } = await service.create(author.id, request.id, draft());
    expect(await failure(service.setHelpful(author.id, suggestion.id, true))).toMatchObject({
      statusCode: 403,
      code: 'own_suggestion',
    });
    await expect(service.setHelpful(author.id, randomUUID(), true)).rejects.toBeInstanceOf(NotFoundException);

    await db.update(suggestions).set({ status: 'removed' }).where(eq(suggestions.id, suggestion.id));
    await expect(service.setHelpful((await person()).id, suggestion.id, true)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(await service.listForRequest(request.id, null)).toEqual([]);
  });

  it('lists what locals said about a place, from every request (PLACE-02)', async () => {
    const place = await newPlace();
    const first = await newRequest();
    const second = await newRequest();
    await service.create((await person({ name: 'Arjun Kale' })).id, first.request.id, draft({ placeId: place.id }));
    await service.create(
      (await person({ name: 'Meera Patil' })).id,
      second.request.id,
      draft({ placeId: place.id, body: 'Ravi fixed my kurta the same evening.', knowledgeSource: 'heard' }),
    );
    const quotes = await service.quotesForPlace(place.id);
    expect(quotes.map((q) => [q.author.displayName, q.knowledgeSource, q.requestId])).toEqual([
      ['Meera Patil', 'heard', second.request.id],
      ['Arjun Kale', 'regular', first.request.id],
    ]);
    expect(await service.quotesForPlace(randomUUID())).toEqual([]);
  });
});
