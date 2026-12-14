import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { CityDto, LocalityDto, MeDto } from '@whereisit/shared-models';
import { firstValueFrom, TimeoutError } from 'rxjs';
import {
  AuthApi,
  CatalogApi,
  FeedApi,
  GeoApi,
  HealthApi,
  MediaApi,
  PlacesApi,
  provideApiClient,
  RequestsApi,
  SuggestionsApi,
  UsersApi,
} from './api-client';
import { ApiError, apiErrorKind, toApiError } from './api-error';

/** A published terms version, as the app sends it. */
const TERMS_VERSION = '2026-12-13';

const pune: CityDto = {
  id: '01936f6c-0000-7000-8000-000000000001',
  slug: 'pune',
  name: 'Pune',
  state: 'Maharashtra',
  centroid: { lat: 18.5204, lng: 73.8567 },
};

const baner: LocalityDto = {
  id: '01936f6c-0000-7000-8000-000000000002',
  slug: 'baner',
  name: 'Baner',
  citySlug: 'pune',
  centroid: { lat: 18.559, lng: 73.7868 },
};

let controller: HttpTestingController | undefined;

function setUp(baseUrl = '/api') {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideApiClient({ baseUrl })],
  });
  controller = TestBed.inject(HttpTestingController);
  return {
    geo: TestBed.inject(GeoApi),
    catalog: TestBed.inject(CatalogApi),
    health: TestBed.inject(HealthApi),
    auth: TestBed.inject(AuthApi),
    users: TestBed.inject(UsersApi),
    media: TestBed.inject(MediaApi),
    requests: TestBed.inject(RequestsApi),
    places: TestBed.inject(PlacesApi),
    suggestions: TestBed.inject(SuggestionsApi),
    feed: TestBed.inject(FeedApi),
    http: controller,
  };
}

/** No request may be left unanswered or unexpected. */
afterEach(() => {
  controller?.verify();
  controller = undefined;
});

describe('GeoApi', () => {
  it('lists cities', async () => {
    const { geo, http } = setUp();
    const result = firstValueFrom(geo.cities());
    http.expectOne({ method: 'GET', url: '/api/cities' }).flush([pune]);
    expect(await result).toEqual([pune]);
  });

  it('lists the localities of a city', async () => {
    const { geo, http } = setUp();
    const result = firstValueFrom(geo.localities('pune'));
    http.expectOne('/api/cities/pune/localities').flush([baner]);
    expect(await result).toEqual([baner]);
  });

  it('rounds coordinates to about 100 m before sending them', async () => {
    const { geo, http } = setUp();
    const result = firstValueFrom(geo.resolveLocality({ lat: 18.5591234, lng: 73.7867891 }));
    const request = http.expectOne((r) => r.url === '/api/localities/resolve');
    expect(request.request.params.get('lat')).toBe('18.559');
    expect(request.request.params.get('lng')).toBe('73.787');
    request.flush(baner);
    expect(await result).toEqual(baner);
  });

  it('fails with not-found outside covered areas', async () => {
    const { geo, http } = setUp();
    const result = firstValueFrom(geo.resolveLocality({ lat: 0, lng: 0 }));
    http
      .expectOne((r) => r.url === '/api/localities/resolve')
      .flush(
        { statusCode: 404, message: "We don't cover this area yet." },
        { status: 404, statusText: 'Not Found' },
      );
    const error = await result.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      kind: 'not-found',
      status: 404,
      message: "We don't cover this area yet.",
    });
  });
});

describe('GeoApi search', () => {
  it('sends the words and the city', async () => {
    const { geo, http } = setUp();
    const found = firstValueFrom(geo.search('Shop 4, Baner & Co', 'pune'));
    const call = http.expectOne((r) => r.url === '/api/geo/search');
    expect(call.request.params.get('q')).toBe('Shop 4, Baner & Co');
    expect(call.request.params.get('citySlug')).toBe('pune');
    call.flush([{ label: 'Baner', detail: 'Pune', point: baner.centroid }]);
    expect(await found).toEqual([{ label: 'Baner', detail: 'Pune', point: baner.centroid }]);
  });
});

describe('CatalogApi and HealthApi', () => {
  it('use the configured base URL without a trailing slash', async () => {
    const { catalog, health, http } = setUp('https://api.example.test/api/');
    const categories = firstValueFrom(catalog.categories());
    const status = firstValueFrom(health.check());
    http.expectOne('https://api.example.test/api/categories').flush([]);
    http.expectOne('https://api.example.test/api/health').flush({ status: 'ok', database: 'up' });
    expect(await categories).toEqual([]);
    expect(await status).toEqual({ status: 'ok', database: 'up' });
  });
});

describe('AuthApi and UsersApi', () => {
  const session = {
    accessToken: 'access',
    accessTokenExpiresAt: '2026-12-13T10:15:00.000Z',
    refreshTokenExpiresAt: '2027-02-11T10:00:00.000Z',
    isNewUser: true,
    user: {
      id: 'u1',
      email: 'a@example.com',
      displayName: null,
      photoUrl: null,
      roles: ['user'],
      homeArea: null,
      inCitySince: null,
      bornHere: false,
      phone: null,
      termsVersion: TERMS_VERSION,
    } satisfies MeDto,
  };

  it('posts sign-in requests with credentials, so the web gets its cookie', async () => {
    const { auth, http } = setUp();
    const sent = firstValueFrom(auth.startEmailSignIn({ email: 'a@example.com' }));
    const start = http.expectOne({ method: 'POST', url: '/api/auth/email/start' });
    expect(start.request.body).toEqual({ email: 'a@example.com' });
    start.flush({ expiresInSeconds: 600, resendAfterSeconds: 30 });
    expect(await sent).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 30 });

    const verified = firstValueFrom(
      auth.verifyEmailCode({ email: 'a@example.com', code: '123456', termsVersion: TERMS_VERSION }),
    );
    const verify = http.expectOne({ method: 'POST', url: '/api/auth/email/verify' });
    expect(verify.request.withCredentials).toBe(true);
    verify.flush(session);
    expect(await verified).toEqual(session);
  });

  it('sends the refresh token in the body on native, and nothing on the web', async () => {
    const { auth, http } = setUp();
    void firstValueFrom(auth.refresh('stored-refresh-token'));
    expect(http.expectOne('/api/auth/refresh').request.body).toEqual({
      refreshToken: 'stored-refresh-token',
    });
    void firstValueFrom(auth.refresh());
    expect(http.expectOne('/api/auth/refresh').request.body).toEqual({});
    void firstValueFrom(auth.signOut());
    expect(http.expectOne({ method: 'POST', url: '/api/auth/sign-out' }).request.body).toEqual({});
  });

  it('reads the signed-in person', async () => {
    const { users, http } = setUp();
    const me = firstValueFrom(users.me());
    http.expectOne({ method: 'GET', url: '/api/me' }).flush(session.user);
    expect(await me).toEqual(session.user);
  });

  it('saves the profile with PUT and runs the phone check', async () => {
    const { users, http } = setUp();
    const profile = {
      displayName: 'Asha',
      homeLocalityId: baner.id,
      inCitySince: '2024-06',
      bornHere: false,
    };
    const saved = firstValueFrom(users.updateProfile(profile));
    const put = http.expectOne({ method: 'PUT', url: '/api/me/profile' });
    expect(put.request.body).toEqual(profile);
    put.flush(session.user);
    expect(await saved).toEqual(session.user);

    const sent = firstValueFrom(users.startPhoneCheck({ phone: '9876543210' }));
    const start = http.expectOne({ method: 'POST', url: '/api/me/phone/start' });
    expect(start.request.body).toEqual({ phone: '9876543210' });
    start.flush({ expiresInSeconds: 600, resendAfterSeconds: 45 });
    expect(await sent).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 45 });

    const verified = firstValueFrom(users.verifyPhone({ phone: '9876543210', code: '123456' }));
    http
      .expectOne({ method: 'POST', url: '/api/me/phone/verify' })
      .flush(
        { statusCode: 409, code: 'phone_taken', message: 'Taken' },
        { status: 409, statusText: 'Conflict' },
      );
    expect(await verified.catch((e: unknown) => e)).toMatchObject({
      kind: 'other',
      status: 409,
      code: 'phone_taken',
    });
  });

  it('surfaces the reason code of a failed sign-in', async () => {
    const { auth, http } = setUp();
    const result = firstValueFrom(
      auth.verifyEmailCode({ email: 'a@example.com', code: '000000', termsVersion: TERMS_VERSION }),
    );
    http
      .expectOne('/api/auth/email/verify')
      .flush(
        { statusCode: 400, code: 'code_wrong', message: "That code isn't right.", attemptsLeft: 4 },
        { status: 400, statusText: 'Bad Request' },
      );
    const error = await result.catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: 'invalid', code: 'code_wrong', body: { attemptsLeft: 4 } });
  });
});

describe('MediaApi', () => {
  const ticket = {
    mediaId: '01936f6c-0000-7000-8000-0000000000d1',
    url: 'https://media.s3.ap-south-1.amazonaws.com/uploads/01936f6c?X-Amz-Signature=abc',
    headers: { 'content-type': 'image/jpeg' },
    expiresAt: '2026-12-13T10:10:00.000Z',
  };

  it('asks for an upload, sends the file to the signed URL, and completes it', async () => {
    const { media, http } = setUp();
    const created = firstValueFrom(
      media.createUpload({ purpose: 'request_photo', contentType: 'image/jpeg', byteSize: 3 }),
    );
    const createCall = http.expectOne({ method: 'POST', url: '/api/media/uploads' });
    expect(createCall.request.body).toEqual({
      purpose: 'request_photo',
      contentType: 'image/jpeg',
      byteSize: 3,
    });
    createCall.flush(ticket);
    expect(await created).toEqual(ticket);

    const file = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });
    const uploaded = firstValueFrom(media.upload(ticket, file));
    const put = http.expectOne({ method: 'PUT', url: ticket.url });
    expect(put.request.body).toBe(file);
    expect(put.request.headers.get('content-type')).toBe('image/jpeg');
    expect(put.request.withCredentials).toBe(false);
    put.flush('');
    await expect(uploaded).resolves.toBeUndefined();

    const done = firstValueFrom(media.complete(ticket.mediaId));
    http
      .expectOne({ method: 'POST', url: `/api/media/${ticket.mediaId}/complete` })
      .flush({ id: ticket.mediaId, url: '/m/x.webp', width: 4, height: 3 });
    expect(await done).toMatchObject({ width: 4 });
  });

  it('reports a refused upload as an ApiError', async () => {
    const { media, http } = setUp();
    const uploaded = firstValueFrom(media.upload(ticket, new Blob(['x'])));
    http.expectOne(ticket.url).flush('<Error/>', { status: 403, statusText: 'Forbidden' });
    await expect(uploaded).rejects.toMatchObject({ kind: 'forbidden', status: 403 });
  });
});

describe('RequestsApi', () => {
  it('posts a request', async () => {
    const { requests, http } = setUp();
    const draft = {
      clientRef: '01936f6c-0000-7000-8000-0000000000c1',
      title: 'Tailor who can alter a blazer',
      localityId: baner.id,
      urgency: 'today' as const,
    };
    const posted = firstValueFrom(requests.create(draft));
    const call = http.expectOne({ method: 'POST', url: '/api/requests' });
    expect(call.request.body).toEqual(draft);
    call.flush({ id: 'r1' });
    expect(await posted).toEqual({ id: 'r1' });
  });

  it('lists a locality page by page, and reads one request', async () => {
    const { requests, http } = setUp();
    const first = firstValueFrom(requests.list({ localityId: baner.id }));
    http
      .expectOne((r) => r.url === '/api/requests' && r.params.toString() === `localityId=${baner.id}`)
      .flush({ items: [], nextCursor: null });
    expect(await first).toEqual({ items: [], nextCursor: null });

    const next = firstValueFrom(requests.list({ localityId: baner.id, cursor: 'c9', limit: 10 }));
    const call = http.expectOne((r) => r.url === '/api/requests');
    expect(call.request.params.get('cursor')).toBe('c9');
    expect(call.request.params.get('limit')).toBe('10');
    call.flush({ items: [], nextCursor: null });
    await next;

    const one = firstValueFrom(requests.byId('r 1'));
    http.expectOne({ method: 'GET', url: '/api/requests/r%201' }).flush({ id: 'r 1' });
    expect(await one).toEqual({ id: 'r 1' });
  });
});

describe('PlacesApi', () => {
  it('adds a place, and reports a possible duplicate with its candidates', async () => {
    const { places, http } = setUp();
    const form = {
      clientRef: '01936f6c-0000-7000-8000-0000000000d1',
      name: 'Lakshmi Tailors',
      categoryId: '01936f6c-0000-7000-8000-0000000000e1',
      location: { lat: 18.5591, lng: 73.7868 },
    };
    const added = firstValueFrom(places.create(form));
    const call = http.expectOne({ method: 'POST', url: '/api/places' });
    expect(call.request.body).toEqual(form);
    call.flush({ id: 'p1' });
    expect(await added).toEqual({ id: 'p1' });

    const refused = firstValueFrom(places.create(form)).catch((error: unknown) => error);
    http.expectOne({ method: 'POST', url: '/api/places' }).flush(
      {
        statusCode: 409,
        code: 'possible_duplicate',
        message: 'A place with a similar name is already here.',
        candidates: [{ id: 'p0', name: 'Laxmi Tailors', distanceMeters: 60 }],
      },
      { status: 409, statusText: 'Conflict' },
    );
    const error = (await refused) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('possible_duplicate');
    expect((error.body as { candidates: unknown[] }).candidates).toHaveLength(1);
  });

  it('asks for similar places near the pin, keeping its precision', async () => {
    const { places, http } = setUp();
    const found = firstValueFrom(
      places.similar({ name: 'Laxmi Tailors', lat: 18.559123, lng: 73.786845 }),
    );
    const call = http.expectOne((r) => r.url === '/api/places/similar');
    expect(call.request.params.get('name')).toBe('Laxmi Tailors');
    expect(call.request.params.get('lat')).toBe('18.559123');
    expect(call.request.params.get('lng')).toBe('73.786845');
    call.flush([]);
    expect(await found).toEqual([]);
  });

  it('lists a locality page by page, and reads one place', async () => {
    const { places, http } = setUp();
    const page = firstValueFrom(places.list({ localityId: baner.id, cursor: 'c9', limit: 10 }));
    const call = http.expectOne((r) => r.url === '/api/places');
    expect(call.request.params.get('localityId')).toBe(baner.id);
    expect(call.request.params.get('cursor')).toBe('c9');
    expect(call.request.params.get('limit')).toBe('10');
    call.flush({ items: [], nextCursor: null });
    expect(await page).toEqual({ items: [], nextCursor: null });

    const one = firstValueFrom(places.byId('p 1'));
    http.expectOne({ method: 'GET', url: '/api/places/p%201' }).flush({ id: 'p 1' });
    expect(await one).toEqual({ id: 'p 1' });
  });
});

describe('PlacesApi search', () => {
  it('searches by name near a point, or lists a category without one', async () => {
    const { places, http } = setUp();
    const byName = firstValueFrom(places.search({ lat: 18.559, lng: 73.7868, q: 'laxmi' }));
    const call = http.expectOne((r) => r.url === '/api/places/search');
    expect(call.request.params.get('q')).toBe('laxmi');
    expect(call.request.params.get('lat')).toBe('18.559');
    expect(call.request.params.has('categoryId')).toBe(false);
    call.flush([{ id: 'p1', distanceMeters: 350 }]);
    expect(await byName).toEqual([{ id: 'p1', distanceMeters: 350 }]);

    const byCategory = firstValueFrom(
      places.search({ lat: 18.559, lng: 73.7868, categoryId: 'c1', limit: 5 }),
    );
    const second = http.expectOne((r) => r.url === '/api/places/search');
    expect(second.request.params.has('q')).toBe(false);
    expect(second.request.params.get('categoryId')).toBe('c1');
    expect(second.request.params.get('limit')).toBe('5');
    second.flush([]);
    await byCategory;
  });
});

describe('SuggestionsApi', () => {
  const draft = {
    clientRef: '01936f6c-0000-7000-8000-0000000000d2',
    body: 'Did my suit in 2 days at a fair price.',
    placeId: 'p1',
    knowledgeSource: 'regular' as const,
    affiliation: 'none' as const,
  };

  it('lists and posts suggestions on a request', async () => {
    const { suggestions, http } = setUp();
    const list = firstValueFrom(suggestions.forRequest('r 1'));
    http.expectOne({ method: 'GET', url: '/api/requests/r%201/suggestions' }).flush([]);
    expect(await list).toEqual([]);

    const posted = firstValueFrom(suggestions.create('r1', draft));
    const call = http.expectOne({ method: 'POST', url: '/api/requests/r1/suggestions' });
    expect(call.request.body).toEqual(draft);
    call.flush({ id: 's1' });
    expect(await posted).toEqual({ id: 's1' });
  });

  it('names the suggestion already there when a place was suggested before', async () => {
    const { suggestions, http } = setUp();
    const refused = firstValueFrom(suggestions.create('r1', draft)).catch((error: unknown) => error);
    http.expectOne({ method: 'POST', url: '/api/requests/r1/suggestions' }).flush(
      { statusCode: 409, code: 'already_suggested', message: 'Already suggested.', suggestionId: 's0' },
      { status: 409, statusText: 'Conflict' },
    );
    const error = (await refused) as ApiError;
    expect(error.code).toBe('already_suggested');
    expect((error.body as { suggestionId: string }).suggestionId).toBe('s0');
  });

  it('marks and unmarks a suggestion helpful, and reads quotes for a place', async () => {
    const { suggestions, http } = setUp();
    const marked = firstValueFrom(suggestions.markHelpful('s1'));
    const put = http.expectOne({ method: 'PUT', url: '/api/suggestions/s1/vote' });
    expect(put.request.body).toEqual({});
    put.flush({ helpfulCount: 3, helpfulByViewer: true });
    expect(await marked).toEqual({ helpfulCount: 3, helpfulByViewer: true });

    const unmarked = firstValueFrom(suggestions.unmarkHelpful('s1'));
    http
      .expectOne({ method: 'DELETE', url: '/api/suggestions/s1/vote' })
      .flush({ helpfulCount: 2, helpfulByViewer: false });
    expect(await unmarked).toEqual({ helpfulCount: 2, helpfulByViewer: false });

    const quotes = firstValueFrom(suggestions.forPlace('p1'));
    http.expectOne({ method: 'GET', url: '/api/places/p1/suggestions' }).flush([]);
    expect(await quotes).toEqual([]);
  });
});

describe('FeedApi', () => {
  it('sends the area, radius and categories, and pages on', async () => {
    const { feed, http } = setUp();
    const page = firstValueFrom(
      feed.list({ localityId: baner.id, radiusKm: 15, categoryIds: ['c1', 'c2'], cursor: '0.x' }),
    );
    const call = http.expectOne((r) => r.url === '/api/feed');
    expect(call.request.params.get('localityId')).toBe(baner.id);
    expect(call.request.params.get('radiusKm')).toBe('15');
    expect(call.request.params.get('categoryIds')).toBe('c1,c2');
    expect(call.request.params.get('cursor')).toBe('0.x');
    call.flush({ items: [], nextCursor: null });
    expect(await page).toEqual({ items: [], nextCursor: null });

    const plain = firstValueFrom(feed.list({ localityId: baner.id, categoryIds: [] }));
    const second = http.expectOne((r) => r.url === '/api/feed');
    expect(second.request.params.keys()).toEqual(['localityId']);
    second.flush({ items: [], nextCursor: null });
    await plain;
  });
});

describe('UsersApi profile photo', () => {
  it('sets and removes the photo', async () => {
    const { users, http } = setUp();
    const set = firstValueFrom(users.setPhoto({ mediaId: 'm1' }));
    const put = http.expectOne({ method: 'PUT', url: '/api/me/photo' });
    expect(put.request.body).toEqual({ mediaId: 'm1' });
    put.flush({ photoUrl: '/m/m1.webp' });
    await set;

    const removed = firstValueFrom(users.removePhoto());
    http.expectOne({ method: 'DELETE', url: '/api/me/photo' }).flush({ photoUrl: null });
    expect(await removed).toEqual({ photoUrl: null });
  });
});

describe('toApiError', () => {
  const http = (status: number, error: unknown = null) =>
    new HttpErrorResponse({ status, error, url: '/api/x' });

  it.each([
    [http(0), 'network', 0],
    [http(401, { code: 'access_token_invalid' }), 'unauthorized', 401],
    [http(403, { code: 'account_suspended' }), 'forbidden', 403],
    [http(404, { message: 'Missing' }), 'not-found', 404],
    [http(429), 'rate-limited', 429],
    [http(503, { status: 'error', database: 'down' }), 'server', 503],
    [http(409, { message: 'Conflict' }), 'other', 409],
  ] as const)('maps %#: status %s to %s', (input, kind, status) => {
    expect(toApiError(input)).toMatchObject({ kind, status });
  });

  it('keeps validation issues', () => {
    const error = toApiError(
      http(400, {
        statusCode: 400,
        message: 'Invalid request',
        issues: [{ path: 'lat', message: 'Too big' }],
      }),
    );
    expect(error).toMatchObject({ kind: 'invalid', issues: [{ path: 'lat', message: 'Too big' }] });
  });

  it('treats a timeout as a network problem', () => {
    expect(toApiError(new TimeoutError())).toMatchObject({ kind: 'network', status: 0 });
  });

  it('leaves programming errors alone', () => {
    const bug = new TypeError('oops');
    expect(toApiError(bug)).toBe(bug);
  });
});

describe('apiErrorKind', () => {
  it('reads the kind directly or from an Angular resource wrapper', () => {
    const error = new ApiError('network', 0, 'offline');
    expect(apiErrorKind(error)).toBe('network');
    expect(apiErrorKind(new Error('wrapped', { cause: error }))).toBe('network');
    expect(apiErrorKind(new Error('unknown'))).toBe('other');
  });
});
