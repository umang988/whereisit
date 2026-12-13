import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/provide';
import { provideApiClient } from '@whereisit/api-client';
import type { CategoryDto } from '@whereisit/shared-models';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { registerIcons } from '../icons';
import { MemoryStorage } from '../testing/fixtures';
import { ExplorePage } from './explore-page';

const tailoring: CategoryDto = {
  id: '0193a000-0000-7000-8000-000000000031',
  slug: 'tailoring',
  name: 'Tailoring',
  parentSlug: null,
  synonyms: ['darzi', 'alteration'],
};

async function render() {
  registerIcons();
  TestBed.configureTestingModule({
    imports: [ExplorePage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideApiClient({ baseUrl: '/api' }),
      { provide: KEY_VALUE_STORAGE, useValue: new MemoryStorage() },
    ],
  });
  const fixture = TestBed.createComponent(ExplorePage);
  const http = TestBed.inject(HttpTestingController);
  const element = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await TestBed.inject(ApplicationRef).whenStable();
    await fixture.whenStable();
  };
  // Let the resource send its request before the test answers it.
  TestBed.tick();
  return { fixture, http, element, settle };
}

describe('ExplorePage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('shows a skeleton, then the categories with the other words people use', async () => {
    const { http, element, settle } = await render();
    expect(element.querySelector('wi-list-skeleton')).not.toBeNull();

    http.expectOne('/api/categories').flush([tailoring]);
    await settle();

    expect(element.querySelector('wi-list-skeleton')).toBeNull();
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
});
