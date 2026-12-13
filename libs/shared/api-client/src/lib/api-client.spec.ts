import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { CityDto, LocalityDto, MeDto } from '@whereisit/shared-models';
import { firstValueFrom, TimeoutError } from 'rxjs';
import { AuthApi, CatalogApi, GeoApi, HealthApi, provideApiClient, UsersApi } from './api-client';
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
