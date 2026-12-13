import { HttpClient, HttpParams } from '@angular/common/http';
import {
  type EnvironmentProviders,
  inject,
  InjectionToken,
  makeEnvironmentProviders,
} from '@angular/core';
import type {
  AppleSignInRequest,
  AuthSessionDto,
  CategoryDto,
  CityDto,
  CodeSentDto,
  EmailCodeSentDto,
  EmailCodeStartRequest,
  EmailCodeVerifyRequest,
  GoogleSignInRequest,
  HealthDto,
  LatLng,
  LocalityDto,
  MeDto,
  PhoneCheckStartRequest,
  PhoneCheckVerifyRequest,
  UpdateProfileRequest,
} from '@whereisit/shared-models';
import type { Observable } from 'rxjs';
import { apiCall } from './api-error';

/** Base URL of the API including its `/api` prefix, without a trailing slash. */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL');

/**
 * Typed client for the WhereIsIt API. Request and response types come from
 * `@whereisit/shared-models`, the same types the API returns, so both ends
 * stay in step at compile time. One class per API module.
 */
abstract class ApiResource {
  protected readonly http = inject(HttpClient);
  protected readonly baseUrl = inject(API_BASE_URL);

  protected get<T>(path: string, params?: HttpParams): Observable<T> {
    return this.http.get<T>(`${this.baseUrl}${path}`, { params }).pipe(apiCall<T>());
  }

  /** `withCredentials` sends and accepts cookies when the API is on another origin of the same site. */
  protected post<T>(path: string, body: object = {}, withCredentials = false): Observable<T> {
    return this.http
      .post<T>(`${this.baseUrl}${path}`, body, { withCredentials })
      .pipe(apiCall<T>());
  }

  protected put<T>(path: string, body: object): Observable<T> {
    return this.http.put<T>(`${this.baseUrl}${path}`, body).pipe(apiCall<T>());
  }
}

export class HealthApi extends ApiResource {
  check(): Observable<HealthDto> {
    return this.get<HealthDto>('/health');
  }
}

export class GeoApi extends ApiResource {
  /** Cities that are open. */
  cities(): Observable<CityDto[]> {
    return this.get<CityDto[]>('/cities');
  }

  /** Localities of a city, sorted by name. */
  localities(citySlug: string): Observable<LocalityDto[]> {
    return this.get<LocalityDto[]>(`/cities/${encodeURIComponent(citySlug)}/localities`);
  }

  /**
   * The locality containing a point. Fails with `not-found` outside covered areas.
   * Coordinates are rounded to 3 decimals (about 100 m) before they leave the
   * device: enough to find a locality, and no more precise than it needs to be.
   */
  resolveLocality(point: LatLng): Observable<LocalityDto> {
    const params = new HttpParams()
      .set('lat', roundCoordinate(point.lat))
      .set('lng', roundCoordinate(point.lng));
    return this.get<LocalityDto>('/localities/resolve', params);
  }
}

export class CatalogApi extends ApiResource {
  /** Active categories with their synonyms. */
  categories(): Observable<CategoryDto[]> {
    return this.get<CategoryDto[]>('/categories');
  }
}

/**
 * Sign-in and sessions. On Android and iOS pass `tokenTransport: 'body'` and
 * keep the refresh token in secure storage; on the web leave it out, and the
 * API keeps the refresh token in an httpOnly cookie the app never sees.
 */
export class AuthApi extends ApiResource {
  /** Emails a 6-digit code. Answers the same whether or not the address has an account. */
  startEmailSignIn(request: EmailCodeStartRequest): Observable<EmailCodeSentDto> {
    return this.post<EmailCodeSentDto>('/auth/email/start', request);
  }

  verifyEmailCode(request: EmailCodeVerifyRequest): Observable<AuthSessionDto> {
    return this.post<AuthSessionDto>('/auth/email/verify', request, true);
  }

  signInWithGoogle(request: GoogleSignInRequest): Observable<AuthSessionDto> {
    return this.post<AuthSessionDto>('/auth/google', request, true);
  }

  signInWithApple(request: AppleSignInRequest): Observable<AuthSessionDto> {
    return this.post<AuthSessionDto>('/auth/apple', request, true);
  }

  /**
   * New tokens. Pass the stored refresh token on Android and iOS; leave it out
   * on the web, where the cookie goes instead. Run one refresh at a time: a
   * second refresh with the same token fails with `refresh_token_superseded`.
   */
  refresh(refreshToken?: string): Observable<AuthSessionDto> {
    return this.post<AuthSessionDto>('/auth/refresh', refreshToken ? { refreshToken } : {}, true);
  }

  /** Signs this device out. */
  signOut(refreshToken?: string): Observable<void> {
    return this.post<void>('/auth/sign-out', refreshToken ? { refreshToken } : {}, true);
  }

  /** Signs out every device, this one included. Needs the access token. */
  signOutEverywhere(): Observable<void> {
    return this.post<void>('/auth/sign-out-everywhere', {}, true);
  }
}

/** The signed-in person: profile and phone check. Every call needs the access token. */
export class UsersApi extends ApiResource {
  me(): Observable<MeDto> {
    return this.get<MeDto>('/me');
  }

  /** Saves the whole profile (AUTH-03). Answers with the updated person. */
  updateProfile(request: UpdateProfileRequest): Observable<MeDto> {
    return this.put<MeDto>('/me/profile', request);
  }

  /** Sends a code on WhatsApp to an Indian mobile number (AUTH-08). */
  startPhoneCheck(request: PhoneCheckStartRequest): Observable<CodeSentDto> {
    return this.post<CodeSentDto>('/me/phone/start', request);
  }

  /**
   * Checks the code and links the number. Fails with code `phone_taken` when
   * another account already has it. Answers with the updated person.
   */
  verifyPhone(request: PhoneCheckVerifyRequest): Observable<MeDto> {
    return this.post<MeDto>('/me/phone/verify', request);
  }
}

export interface ApiClientOptions {
  /** For example `/api` on the web, or an absolute URL in a native build. */
  baseUrl: string;
}

/** Provides the API client classes. Needs `provideHttpClient()` as well. */
export function provideApiClient(options: ApiClientOptions): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: API_BASE_URL, useValue: options.baseUrl.replace(/\/+$/, '') },
    { provide: HealthApi, useFactory: () => new HealthApi() },
    { provide: GeoApi, useFactory: () => new GeoApi() },
    { provide: CatalogApi, useFactory: () => new CatalogApi() },
    { provide: AuthApi, useFactory: () => new AuthApi() },
    { provide: UsersApi, useFactory: () => new UsersApi() },
  ]);
}

function roundCoordinate(value: number): string {
  return (Math.round(value * 1000) / 1000).toString();
}
