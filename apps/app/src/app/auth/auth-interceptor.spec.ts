import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideApiClient } from '@whereisit/api-client';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth-interceptor';
import { Session } from './session';

function setUp(token: string | null = 'old-token') {
  const session = {
    accessToken: vi.fn(async () => token),
    tokenAfterRejection: vi.fn(async (): Promise<string | null> => 'new-token'),
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([authInterceptor])),
      provideHttpClientTesting(),
      provideApiClient({ baseUrl: '/api' }),
      { provide: Session, useValue: session },
    ],
  });
  return {
    session,
    http: TestBed.inject(HttpClient),
    backend: TestBed.inject(HttpTestingController),
  };
}

/** Lets the interceptor's token lookup finish before the test answers the request. */
const tick = () => new Promise((resolve) => setTimeout(resolve));

const rejected = { statusCode: 401, code: 'access_token_invalid', message: 'Sign in to continue.' };
const unauthorized = { status: 401, statusText: 'Unauthorized' };

describe('authInterceptor', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('adds the access token to API calls', async () => {
    const { http, backend } = setUp();
    const result = firstValueFrom(http.get('/api/me'));
    await tick();
    const request = backend.expectOne('/api/me');
    expect(request.request.headers.get('authorization')).toBe('Bearer old-token');
    request.flush({ ok: true });
    await expect(result).resolves.toEqual({ ok: true });
  });

  it('sends calls without a token while signed out', async () => {
    const { http, backend } = setUp(null);
    void firstValueFrom(http.get('/api/categories'));
    await tick();
    const request = backend.expectOne('/api/categories');
    expect(request.request.headers.has('authorization')).toBe(false);
    request.flush([]);
  });

  it('leaves other hosts and the sign-in calls alone', async () => {
    const { http, backend, session } = setUp();
    void firstValueFrom(http.get('https://tiles.example.com/1/2/3.png'));
    void firstValueFrom(http.post('/api/auth/refresh', {}));
    void firstValueFrom(http.post('/api/auth/email/verify', {}));
    await tick();
    expect(backend.expectOne('https://tiles.example.com/1/2/3.png').request.headers.has('authorization')).toBe(false);
    expect(backend.expectOne('/api/auth/refresh').request.headers.has('authorization')).toBe(false);
    expect(backend.expectOne('/api/auth/email/verify').request.headers.has('authorization')).toBe(false);
    expect(session.accessToken).not.toHaveBeenCalled();
  });

  it('sends the token to "sign out everywhere", which needs it', async () => {
    const { http, backend } = setUp();
    void firstValueFrom(http.post('/api/auth/sign-out-everywhere', {}));
    await tick();
    const request = backend.expectOne('/api/auth/sign-out-everywhere');
    expect(request.request.headers.get('authorization')).toBe('Bearer old-token');
    request.flush(null);
  });

  it('refreshes once and retries a call whose token was refused', async () => {
    const { http, backend, session } = setUp();
    const result = firstValueFrom(http.get('/api/me'));
    await tick();
    backend.expectOne('/api/me').flush(rejected, unauthorized);
    await tick();
    expect(session.tokenAfterRejection).toHaveBeenCalledWith('old-token');
    const retry = backend.expectOne('/api/me');
    expect(retry.request.headers.get('authorization')).toBe('Bearer new-token');
    retry.flush({ ok: true });
    await expect(result).resolves.toEqual({ ok: true });
  });

  it('gives up after one retry', async () => {
    const { http, backend } = setUp();
    const result = firstValueFrom(http.get('/api/me')).catch((e: unknown) => e);
    await tick();
    backend.expectOne('/api/me').flush(rejected, unauthorized);
    await tick();
    backend.expectOne('/api/me').flush(rejected, unauthorized);
    expect(await result).toMatchObject({ status: 401 });
  });

  it('fails the call when the session is over', async () => {
    const { http, backend, session } = setUp();
    session.tokenAfterRejection.mockResolvedValue(null);
    const result = firstValueFrom(http.get('/api/me')).catch((e: unknown) => e);
    await tick();
    backend.expectOne('/api/me').flush(rejected, unauthorized);
    expect(await result).toMatchObject({ status: 401 });
  });

  it('passes other failures through without refreshing', async () => {
    const { http, backend, session } = setUp();
    const result = firstValueFrom(http.get('/api/me')).catch((e: unknown) => e);
    await tick();
    backend
      .expectOne('/api/me')
      .flush({ statusCode: 403, code: 'forbidden', message: 'No' }, { status: 403, statusText: 'Forbidden' });
    expect(await result).toMatchObject({ status: 403 });
    expect(session.tokenAfterRejection).not.toHaveBeenCalled();
  });
});
