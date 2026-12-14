import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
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
  CreatePlaceRequest,
  CreateRequestRequest,
  CreateSuggestionRequest,
  CreateUploadRequest,
  EmailCodeSentDto,
  EmailCodeStartRequest,
  EmailCodeVerifyRequest,
  FeedPageDto,
  FeedQuery,
  GeoSearchResultDto,
  GoogleSignInRequest,
  HealthDto,
  LatLng,
  ListPlacesQuery,
  ListRequestsQuery,
  LocalityDto,
  MediaDto,
  MediaUploadDto,
  MeDto,
  NearbyPlaceDto,
  PhoneCheckStartRequest,
  PhoneCheckVerifyRequest,
  PlaceDto,
  PlacePageDto,
  PlaceQuoteDto,
  RequestDto,
  RequestPageDto,
  SearchPlacesQuery,
  SetProfilePhotoRequest,
  SimilarPlaceDto,
  SimilarPlacesQuery,
  SuggestionDto,
  SuggestionVoteDto,
  UpdateProfileRequest,
} from '@whereisit/shared-models';
import { map, type Observable } from 'rxjs';
import { apiCall, UPLOAD_TIMEOUT_MS } from './api-error';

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

  protected delete<T>(path: string): Observable<T> {
    return this.http.delete<T>(`${this.baseUrl}${path}`).pipe(apiCall<T>());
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

  /** Spots in a city matching the words (an area, a road, a landmark), best first. */
  search(query: string, citySlug: string): Observable<GeoSearchResultDto[]> {
    const params = new HttpParams().set('q', query).set('citySlug', citySlug);
    return this.get<GeoSearchResultDto[]>('/geo/search', params);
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

  /** Sets the profile photo to a completed upload with purpose `avatar` (AUTH-03). */
  setPhoto(request: SetProfilePhotoRequest): Observable<MeDto> {
    return this.put<MeDto>('/me/photo', request);
  }

  removePhoto(): Observable<MeDto> {
    return this.delete<MeDto>('/me/photo');
  }
}

/**
 * Image uploads, in three steps: `createUpload`, then `upload` the file to
 * the URL it gives (straight to storage, not through the API), then
 * `complete`, which answers with the processed, public image.
 */
export class MediaApi extends ApiResource {
  createUpload(request: CreateUploadRequest): Observable<MediaUploadDto> {
    return this.post<MediaUploadDto>('/media/uploads', request);
  }

  /**
   * Sends the file to the signed URL. The URL is usually another host (the
   * bucket), so this carries no cookies, and only the headers it was signed for.
   */
  upload(ticket: MediaUploadDto, file: Blob): Observable<void> {
    return this.http
      .put(ticket.url, file, { headers: new HttpHeaders(ticket.headers), responseType: 'text' })
      .pipe(
        map(() => undefined),
        apiCall<void>(UPLOAD_TIMEOUT_MS),
      );
  }

  /** Fails with code `upload_missing` if the file hasn't arrived, `not_an_image` if it can't be used. */
  complete(mediaId: string): Observable<MediaDto> {
    return this.post<MediaDto>(`/media/${encodeURIComponent(mediaId)}/complete`);
  }
}

/** Requests (ASK-01). Reading needs no account; posting does. */
export class RequestsApi extends ApiResource {
  /**
   * Posts a request. Send the same `clientRef` again to retry safely: the API
   * answers with the request already posted. Fails with `rate-limited` after
   * 5 in an hour, and with code `content_not_allowed` or `name_required`.
   */
  create(request: CreateRequestRequest): Observable<RequestDto> {
    return this.post<RequestDto>('/requests', request);
  }

  /** Requests in a locality, newest first. */
  list(query: ListRequestsQuery): Observable<RequestPageDto> {
    let params = new HttpParams().set('localityId', query.localityId);
    if (query.cursor) params = params.set('cursor', query.cursor);
    if (query.limit) params = params.set('limit', query.limit);
    return this.get<RequestPageDto>('/requests', params);
  }

  /** One request. Fails with `not-found` once it has been removed. */
  byId(id: string): Observable<RequestDto> {
    return this.get<RequestDto>(`/requests/${encodeURIComponent(id)}`);
  }
}

/** Places (PLACE-01..03). Reading needs no account; adding needs a verified phone. */
export class PlacesApi extends ApiResource {
  /**
   * Adds a place. Send the same `clientRef` again to retry safely. Fails with
   * code `possible_duplicate` (409, `candidates` in the body) when similar
   * places are near the pin, `phone_required` (403), `outside_area`,
   * `content_not_allowed`, or `rate-limited`.
   */
  create(request: CreatePlaceRequest): Observable<PlaceDto> {
    return this.post<PlaceDto>('/places', request);
  }

  /** Places within 100 m of the pin with a name like this one: probably the same place. */
  similar(query: SimilarPlacesQuery): Observable<SimilarPlaceDto[]> {
    const params = new HttpParams()
      .set('name', query.name)
      .set('lat', query.lat)
      .set('lng', query.lng);
    return this.get<SimilarPlaceDto[]>('/places/similar', params);
  }

  /** Active places in a locality, newest first. */
  list(query: ListPlacesQuery): Observable<PlacePageDto> {
    let params = new HttpParams().set('localityId', query.localityId);
    if (query.cursor) params = params.set('cursor', query.cursor);
    if (query.limit) params = params.set('limit', query.limit);
    return this.get<PlacePageDto>('/places', params);
  }

  /** One place. Fails with `not-found` once removed; a merged one names `mergedIntoId`. */
  byId(id: string): Observable<PlaceDto> {
    return this.get<PlaceDto>(`/places/${encodeURIComponent(id)}`);
  }

  /**
   * Places near a point, to pick one to suggest: by name with `q`, best match
   * then nearest, or the nearest in a category with only `categoryId`.
   */
  search(query: SearchPlacesQuery): Observable<NearbyPlaceDto[]> {
    let params = new HttpParams().set('lat', query.lat).set('lng', query.lng);
    if (query.q) params = params.set('q', query.q);
    if (query.categoryId) params = params.set('categoryId', query.categoryId);
    if (query.limit) params = params.set('limit', query.limit);
    return this.get<NearbyPlaceDto[]>('/places/search', params);
  }
}

/**
 * Suggestions (ANS-01..04) and what they say about places. Reading needs no
 * account; suggesting and marking helpful need a verified phone (403 code
 * `phone_required` otherwise).
 */
export class SuggestionsApi extends ApiResource {
  /**
   * A request's suggestions, best first, with trust lines. Signed in, each
   * says whether the viewer marked it helpful.
   */
  forRequest(requestId: string): Observable<SuggestionDto[]> {
    return this.get<SuggestionDto[]>(`/requests/${encodeURIComponent(requestId)}/suggestions`);
  }

  /**
   * Suggests a place or gives advice. Send the same `clientRef` again to retry
   * safely. Fails with code `already_suggested` (409, `suggestionId` in the
   * body), `own_request`, `too_many_on_request`, `request_closed`,
   * `place_unavailable`, `contact_details_not_allowed`, `content_not_allowed`,
   * `name_required`, or `rate-limited`.
   */
  create(requestId: string, request: CreateSuggestionRequest): Observable<SuggestionDto> {
    return this.post<SuggestionDto>(`/requests/${encodeURIComponent(requestId)}/suggestions`, request);
  }

  /** Marks a suggestion helpful. Fails with code `own_suggestion` on your own. */
  markHelpful(suggestionId: string): Observable<SuggestionVoteDto> {
    return this.put<SuggestionVoteDto>(`/suggestions/${encodeURIComponent(suggestionId)}/vote`, {});
  }

  unmarkHelpful(suggestionId: string): Observable<SuggestionVoteDto> {
    return this.delete<SuggestionVoteDto>(`/suggestions/${encodeURIComponent(suggestionId)}/vote`);
  }

  /** What locals said about a place in their suggestions, best first. */
  forPlace(placeId: string): Observable<PlaceQuoteDto[]> {
    return this.get<PlaceQuoteDto[]>(`/places/${encodeURIComponent(placeId)}/suggestions`);
  }
}

/** "Can you help?" (FEED-01). Readable without an account. */
export class FeedApi extends ApiResource {
  /** Open requests near an area, unanswered first. Pass `nextCursor` back as `cursor` for more. */
  list(query: FeedQuery): Observable<FeedPageDto> {
    let params = new HttpParams().set('localityId', query.localityId);
    if (query.radiusKm) params = params.set('radiusKm', query.radiusKm);
    if (query.categoryIds?.length) params = params.set('categoryIds', query.categoryIds.join(','));
    if (query.cursor) params = params.set('cursor', query.cursor);
    if (query.limit) params = params.set('limit', query.limit);
    return this.get<FeedPageDto>('/feed', params);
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
    { provide: MediaApi, useFactory: () => new MediaApi() },
    { provide: RequestsApi, useFactory: () => new RequestsApi() },
    { provide: PlacesApi, useFactory: () => new PlacesApi() },
    { provide: SuggestionsApi, useFactory: () => new SuggestionsApi() },
    { provide: FeedApi, useFactory: () => new FeedApi() },
  ]);
}

function roundCoordinate(value: number): string {
  return (Math.round(value * 1000) / 1000).toString();
}
