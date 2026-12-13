import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { CityDto, LocalityDto } from '@whereisit/shared-models';
import { firstValueFrom, TimeoutError } from 'rxjs';
import { CatalogApi, GeoApi, HealthApi, provideApiClient } from './api-client';
import { ApiError, apiErrorKind, toApiError } from './api-error';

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

describe('toApiError', () => {
  const http = (status: number, error: unknown = null) =>
    new HttpErrorResponse({ status, error, url: '/api/x' });

  it.each([
    [http(0), 'network', 0],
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
