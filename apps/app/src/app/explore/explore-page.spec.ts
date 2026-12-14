import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/provide';
import { provideApiClient } from '@whereisit/api-client';
import type { CategoryDto, PlacePageDto, PlaceSummaryDto } from '@whereisit/shared-models';
import { AREA_STORAGE_KEY, AreaStore } from '../area/area-store';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import { baner, banerArea, lakshmiTailors, MemoryStorage } from '../testing/fixtures';
import { ExplorePage } from './explore-page';

const tailoring: CategoryDto = {
  id: '0193a000-0000-7000-8000-000000000031',
  slug: 'tailoring',
  name: 'Tailoring',
  parentSlug: null,
  synonyms: ['darzi', 'alteration'],
};

function summary(name: string, overrides: Partial<PlaceSummaryDto> = {}): PlaceSummaryDto {
  const place = lakshmiTailors();
  return {
    id: crypto.randomUUID(),
    name,
    category: place.category,
    localityName: 'Baner',
    location: place.location,
    photo: null,
    status: 'active',
    confirmationsCount: 0,
    ...overrides,
  };
}

async function render(options: { area?: boolean } = {}) {
  registerIcons();
  const storage = new MemoryStorage(
    options.area ? { [AREA_STORAGE_KEY]: JSON.stringify(banerArea) } : {},
  );
  TestBed.configureTestingModule({
    imports: [ExplorePage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideApiClient({ baseUrl: '/api' }),
      { provide: KEY_VALUE_STORAGE, useValue: storage },
    ],
  });
  await TestBed.inject(AreaStore).ready();
  const fixture = TestBed.createComponent(ExplorePage);
  const http = TestBed.inject(HttpTestingController);
  const element = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await TestBed.inject(ApplicationRef).whenStable();
    await fixture.whenStable();
  };
  // Let the resource send its request before the test answers it.
  TestBed.tick();
  return { fixture, http, element, settle, m: TestBed.inject(MESSAGES) };
}

/** The request for a page of Baner's places. */
function placesRequest(http: HttpTestingController, cursor?: string): TestRequest {
  return http.expectOne(
    (request) =>
      request.url === '/api/places' &&
      request.params.get('localityId') === baner.id &&
      request.params.get('cursor') === (cursor ?? null),
  );
}

function page(items: PlaceSummaryDto[], nextCursor: string | null = null): PlacePageDto {
  return { items, nextCursor };
}

/** Lets an answered request reach the page. */
async function answered(settle: () => Promise<void>) {
  for (let turn = 0; turn < 3; turn++) await Promise.resolve();
  TestBed.tick();
  await settle();
}

describe('ExplorePage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('shows a skeleton, then the categories with the other words people use', async () => {
    const { http, element, settle } = await render();
    expect(element.querySelector('wi-list-skeleton')).not.toBeNull();

    http.expectOne('/api/categories').flush([tailoring]);
    await settle();

    expect(element.textContent).toContain('Tailoring');
    expect(element.textContent).toContain('Also: darzi, alteration');
  });

  it('offers a retry when offline', async () => {
    const { http, element, settle } = await render();
    http.expectOne('/api/categories').error(new ProgressEvent('error'));
    await settle();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain("You're offline");
    element.querySelector<HTMLElement>('wi-error-state ion-button')?.click();
    // The retried request is pending, so the app can't be stable until it is answered.
    TestBed.tick();

    http.expectOne('/api/categories').flush([tailoring]);
    await settle();
    expect(element.textContent).toContain('Tailoring');
  });

  it('lists the places added in the area, and shows more on request', async () => {
    const { http, element, settle, m } = await render({ area: true });
    http.expectOne('/api/categories').flush([tailoring]);
    expect(element.querySelector('#places-heading')?.textContent).toContain('Places in Baner');

    placesRequest(http).flush(
      page(
        [summary('Lakshmi Tailors', { confirmationsCount: 2 }), summary('Sai Medical')],
        'next-page',
      ),
    );
    await answered(settle);
    const names = () =>
      [...element.querySelectorAll('section ion-item h3')].map((node) => node.textContent?.trim());
    expect(names()).toEqual(['Lakshmi Tailors', 'Sai Medical']);
    expect(element.querySelector('section ion-item p')?.textContent).toContain(
      'Tailoring and alterations · confirmed by 2',
    );

    const more = [...element.querySelectorAll<HTMLElement>('.more ion-button')];
    expect(more[0]?.textContent).toContain(m.explore.showMore);
    more[0].click();
    TestBed.tick();
    placesRequest(http, 'next-page').flush(page([summary('Joshi Wadewale')]));
    await answered(settle);
    expect(names()).toEqual(['Lakshmi Tailors', 'Sai Medical', 'Joshi Wadewale']);
    expect(element.querySelector('.more')).toBeNull();
  });

  it('invites adding the first place in the area', async () => {
    const { http, element, settle, m } = await render({ area: true });
    http.expectOne('/api/categories').flush([tailoring]);
    placesRequest(http).flush(page([]));
    await answered(settle);
    const empty = element.querySelector('section wi-empty-state');
    expect(empty?.textContent).toContain(m.explore.noPlaces);
    expect(empty?.querySelector('ion-button')?.textContent).toContain(m.explore.addPlace);
  });

  it('shows what is new when the person comes back to Explore', async () => {
    const { fixture, http, element, settle } = await render({ area: true });
    http.expectOne('/api/categories').flush([tailoring]);
    placesRequest(http).flush(page([]));
    await answered(settle);

    // The first entry is the load above; coming back loads again.
    fixture.componentInstance.ionViewWillEnter();
    http.expectNone('/api/places');
    fixture.componentInstance.ionViewWillEnter();
    placesRequest(http).flush(page([summary('Lakshmi Tailors')]));
    await answered(settle);
    expect(element.querySelector('section ion-item h3')?.textContent).toContain('Lakshmi Tailors');
  });

  it('offers a retry when the places could not load', async () => {
    const { http, element, settle } = await render({ area: true });
    http.expectOne('/api/categories').flush([tailoring]);
    placesRequest(http).error(new ProgressEvent('error'));
    await answered(settle);
    const retry = element.querySelector<HTMLElement>('section wi-error-state ion-button');
    expect(retry).not.toBeNull();

    retry?.click();
    placesRequest(http).flush(page([summary('Lakshmi Tailors')]));
    await answered(settle);
    expect(element.querySelector('section wi-error-state')).toBeNull();
    expect(element.querySelector('section ion-item h3')?.textContent).toContain('Lakshmi Tailors');
  });
});
