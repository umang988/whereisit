import { ApiError, type ApiErrorKind } from '@whereisit/api-client';
import type {
  AuthSessionDto,
  CategoryDto,
  CityDto,
  LocalityDto,
  MeDto,
  MediaDto,
  NearbyPlaceDto,
  PlaceDto,
  PlaceQuoteDto,
  RequestDto,
  SimilarPlaceDto,
  SuggestionDto,
} from '@whereisit/shared-models';
import type { SelectedArea } from '../area/area-store';
import type { KeyValueStorage } from '../area/key-value-storage';
import type { RefreshTokenStore } from '../auth/refresh-token-store';

/** Test data and fakes shared by the app's specs. */

export const pune: CityDto = {
  id: '0193a000-0000-7000-8000-000000000001',
  slug: 'pune',
  name: 'Pune',
  state: 'Maharashtra',
  centroid: { lat: 18.5204, lng: 73.8567 },
};

export const mumbai: CityDto = {
  id: '0193a000-0000-7000-8000-000000000002',
  slug: 'mumbai',
  name: 'Mumbai',
  state: 'Maharashtra',
  centroid: { lat: 19.076, lng: 72.8777 },
};

export const baner: LocalityDto = {
  id: '0193a000-0000-7000-8000-000000000011',
  slug: 'baner',
  name: 'Baner',
  citySlug: 'pune',
  centroid: { lat: 18.559, lng: 73.7868 },
};

export const vimanNagar: LocalityDto = {
  id: '0193a000-0000-7000-8000-000000000012',
  slug: 'viman-nagar',
  name: 'Viman Nagar',
  citySlug: 'pune',
  centroid: { lat: 18.5679, lng: 73.9143 },
};

export const bandra: LocalityDto = {
  id: '0193a000-0000-7000-8000-000000000021',
  slug: 'bandra',
  name: 'Bandra',
  citySlug: 'mumbai',
  centroid: { lat: 19.0596, lng: 72.8295 },
};

export const banerArea: SelectedArea = { city: pune, locality: baner };

/** In-memory stand-in for Capacitor Preferences. */
export class MemoryStorage implements KeyValueStorage {
  readonly values = new Map<string, string>();

  constructor(initial: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(initial)) this.values.set(key, value);
  }

  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.values.delete(key);
  }
}

/** A signed-in person with a profile and no verified phone. */
export const asha: MeDto = {
  id: '0193a000-0000-7000-8000-0000000000a1',
  email: 'asha@example.com',
  displayName: 'Asha Rao',
  photoUrl: null,
  roles: ['user'],
  homeArea: banerArea,
  inCitySince: '2024-06',
  bornHere: false,
  phone: null,
  termsVersion: '2026-12-13',
};

export const tailoring: CategoryDto = {
  id: '0193a000-0000-7000-8000-0000000000c1',
  slug: 'tailoring',
  name: 'Tailoring and alterations',
  parentSlug: null,
  synonyms: ['tailor', 'alteration', 'darzi', 'blazer'],
};

export const plumbing: CategoryDto = {
  id: '0193a000-0000-7000-8000-0000000000c2',
  slug: 'plumbing',
  name: 'Plumbing',
  parentSlug: null,
  synonyms: ['plumber', 'leak', 'tap'],
};

/** A request photo as the API answers it, after processing. */
export const requestPhoto: MediaDto = {
  id: '0193a000-0000-7000-8000-0000000000e1',
  url: 'http://localhost:3000/api/media/local/m/0193a000-0000-7000-8000-0000000000e1.webp',
  width: 1200,
  height: 900,
};

/** Asha's request in Baner, an hour old. */
export function blazerRequest(overrides: Partial<RequestDto> = {}): RequestDto {
  return {
    id: '0193a000-0000-7000-8000-0000000000f1',
    title: 'Tailor who can alter a blazer by Friday',
    body: 'Sleeves need shortening.\nNear Baner Road if possible.',
    category: { id: tailoring.id, slug: tailoring.slug, name: tailoring.name },
    area: { city: pune, locality: baner },
    urgency: 'this_week',
    budgetInr: 1500,
    photo: requestPhoto,
    status: 'open',
    suggestionsCount: 0,
    author: {
      id: asha.id,
      displayName: 'Asha Rao',
      photoUrl: null,
      homeCity: 'Pune',
      inCitySince: '2024-06',
      bornHere: false,
    },
    createdAt: new Date(Date.now() - 3_600_000).toISOString(),
    ...overrides,
  };
}

/** A tailor in Baner, added by the community a week ago. */
export function lakshmiTailors(overrides: Partial<PlaceDto> = {}): PlaceDto {
  return {
    id: '0193a000-0000-7000-8000-0000000000b1',
    name: 'Lakshmi Tailors',
    category: { id: tailoring.id, slug: tailoring.slug, name: tailoring.name },
    area: { city: pune, locality: baner },
    location: { lat: 18.5594, lng: 73.7871 },
    addressText: 'Shop 4, opposite the bus stop',
    phone: '+912025678901',
    hours: { opens: '10:00', closes: '20:30', closedDays: ['sun'] },
    photo: null,
    status: 'active',
    mergedIntoId: null,
    confirmationsCount: 0,
    lastConfirmedAt: null,
    checkedAt: new Date(Date.now() - 7 * 86_400_000).toISOString(),
    createdAt: new Date(Date.now() - 7 * 86_400_000).toISOString(),
    ...overrides,
  };
}

/** Lakshmi Tailors as a possible duplicate, 60 m from the pin. */
export function similarLakshmi(): SimilarPlaceDto {
  const place = lakshmiTailors();
  return {
    id: place.id,
    name: place.name,
    category: place.category,
    localityName: 'Baner',
    location: place.location,
    photo: null,
    status: 'active',
    confirmationsCount: 0,
    distanceMeters: 60,
  };
}

/** Lakshmi Tailors as place search finds it, 350 m from the centre of Baner. */
export function nearbyLakshmi(overrides: Partial<NearbyPlaceDto> = {}): NearbyPlaceDto {
  return { ...similarLakshmi(), distanceMeters: 350, ...overrides };
}

/** Arjun, who lives in Aundh, a few years in Pune. */
export const arjun = {
  id: '0193a000-0000-7000-8000-0000000000a2',
  displayName: 'Arjun Kale',
  photoUrl: null,
  homeCity: 'Pune',
  inCitySince: '2017-03',
  bornHere: false,
};

/** Arjun's suggestion of Lakshmi Tailors on Asha's blazer request. */
export function lakshmiSuggestion(overrides: Partial<SuggestionDto> = {}): SuggestionDto {
  const place = lakshmiTailors();
  return {
    id: '0193a000-0000-7000-8000-0000000000d1',
    requestId: blazerRequest().id,
    body: 'Mr Rao does blazers well, ask for him. About Rs 400 for sleeves.',
    place: { ...similarLakshmi(), phone: place.phone, distanceMeters: 350 },
    knowledgeSource: 'regular',
    affiliation: 'none',
    author: arjun,
    trust: { distance: 'under_5km', confirmedSuggestions: 0 },
    helpfulCount: 2,
    helpfulByViewer: false,
    createdAt: new Date(Date.now() - 1_800_000).toISOString(),
    ...overrides,
  };
}

/** What Arjun said about Lakshmi Tailors, as the place page quotes it. */
export function lakshmiQuote(overrides: Partial<PlaceQuoteDto> = {}): PlaceQuoteDto {
  const suggestion = lakshmiSuggestion();
  return {
    id: suggestion.id,
    requestId: suggestion.requestId,
    body: suggestion.body,
    knowledgeSource: suggestion.knowledgeSource,
    affiliation: suggestion.affiliation,
    author: suggestion.author,
    createdAt: suggestion.createdAt,
    ...overrides,
  };
}

let tokenCount = 0;

/** A JWT-shaped access token (unsigned) carrying `iat` and `exp`, as the API issues them. */
export function fakeAccessToken(lifetimeSeconds = 900): string {
  const iat = Math.floor(Date.now() / 1000);
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'HS256' })}.${encode({ sub: 'u', n: ++tokenCount, iat, exp: iat + lifetimeSeconds })}.sig`;
}

/** A sign-in or refresh answer. */
export function authSession(overrides: Partial<AuthSessionDto> = {}): AuthSessionDto {
  return {
    accessToken: fakeAccessToken(),
    accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
    refreshTokenExpiresAt: new Date(Date.now() + 60 * 86_400_000).toISOString(),
    isNewUser: false,
    user: asha,
    ...overrides,
  };
}

/** An API failure as the API client reports it. */
export function apiError(kind: ApiErrorKind, status: number, body: object = {}): ApiError {
  return new ApiError(kind, status, 'failed', [], body);
}

/** In-memory stand-in for the Keystore or Keychain. */
export class MemoryTokenStore implements RefreshTokenStore {
  constructor(public token: string | null = null) {}

  async read(): Promise<string | null> {
    return this.token;
  }

  async write(token: string): Promise<void> {
    this.token = token;
  }

  async clear(): Promise<void> {
    this.token = null;
  }
}
