import { HttpClient, HttpParams } from '@angular/common/http';
import {
  type EnvironmentProviders,
  inject,
  InjectionToken,
  makeEnvironmentProviders,
} from '@angular/core';
import type {
  CategoryDto,
  CityDto,
  HealthDto,
  LatLng,
  LocalityDto,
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
  ]);
}

function roundCoordinate(value: number): string {
  return (Math.round(value * 1000) / 1000).toString();
}
