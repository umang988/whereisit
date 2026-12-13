import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NavController } from '@ionic/angular/nav-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { ToastController } from '@ionic/angular/toast-controller';
import { RequestsApi } from '@whereisit/api-client';
import type { ListRequestsQuery, RequestPageDto } from '@whereisit/shared-models';
import { type Observable, of, throwError } from 'rxjs';
import { AREA_STORAGE_KEY, AreaStore } from '../area/area-store';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import {
  apiError,
  baner,
  banerArea,
  blazerRequest,
  MemoryStorage,
  pune,
  vimanNagar,
} from '../testing/fixtures';
import { HomePage } from './home-page';

const first = blazerRequest();
const second = blazerRequest({
  id: '0193a000-0000-7000-8000-0000000000f0',
  title: 'Where to get a gas cylinder quickly?',
  photo: null,
  category: null,
});

async function render(list: (query: ListRequestsQuery) => Observable<RequestPageDto>) {
  registerIcons();
  const requestsApi = { list: vi.fn(list) };
  const toasts = { create: vi.fn(async () => ({ present: vi.fn(async () => undefined) })) };
  TestBed.configureTestingModule({
    imports: [HomePage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: RequestsApi, useValue: requestsApi },
      { provide: NavController, useValue: { navigateForward: vi.fn(async () => true) } },
      { provide: ToastController, useValue: toasts },
      {
        provide: KEY_VALUE_STORAGE,
        useValue: new MemoryStorage({ [AREA_STORAGE_KEY]: JSON.stringify(banerArea) }),
      },
    ],
  });
  await TestBed.inject(AreaStore).ready();
  const fixture = TestBed.createComponent(HomePage);
  await stable(fixture);
  return {
    fixture,
    requestsApi,
    toasts,
    page: fixture.componentInstance,
    element: fixture.nativeElement as HTMLElement,
    m: TestBed.inject(MESSAGES),
  };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
  await Promise.resolve();
  await fixture.whenStable();
}

function titles(element: HTMLElement): string[] {
  return Array.from(element.querySelectorAll('ion-item h3')).map((h) => h.textContent?.trim() ?? '');
}

/** What Ionic sends when the list reaches the end or is pulled down. */
function ionicEvent(name: string) {
  const target = { complete: vi.fn(async () => undefined) };
  return { event: { type: name, target } as unknown as Event, target };
}

describe('HomePage', () => {
  it('lists the requests in the area being browsed, linking to each', async () => {
    const { element, requestsApi } = await render(() => of({ items: [first, second], nextCursor: null }));
    expect(requestsApi.list).toHaveBeenCalledWith({ localityId: baner.id });
    expect(element.querySelector('.list-heading')?.textContent).toContain('Requests in Baner');
    expect(titles(element)).toEqual([first.title, second.title]);
    const firstItem = element.querySelector('ion-item');
    expect(firstItem?.textContent).toContain('Baner · 1 h ago · Needed this week');
    expect(firstItem?.textContent).toContain('Tailoring and alterations');
    expect(firstItem?.querySelector('ion-thumbnail img')?.getAttribute('alt')).toBe('');
    expect(element.querySelector('ion-infinite-scroll')?.hasAttribute('disabled')).toBeDefined();
  });

  it('invites a request when the area has none', async () => {
    const { element, m } = await render(() => of({ items: [], nextCursor: null }));
    expect(element.textContent).toContain(m.home.emptyTitle);
    expect(element.textContent).toContain(m.home.ask);
  });

  it('offers a retry when the list could not load', async () => {
    let fail = true;
    const { fixture, element } = await render(() =>
      fail ? throwError(() => apiError('network', 0)) : of({ items: [first], nextCursor: null }),
    );
    expect(element.querySelector('wi-error-state')).not.toBeNull();
    fail = false;
    element.querySelector<HTMLElement>('wi-error-state ion-button')?.click();
    await stable(fixture);
    expect(titles(element)).toEqual([first.title]);
  });

  it('loads the next page at the end of the list', async () => {
    const { fixture, element, requestsApi, page } = await render(({ cursor }) =>
      of(cursor ? { items: [second], nextCursor: null } : { items: [first], nextCursor: first.id }),
    );
    const { event, target } = ionicEvent('ionInfinite');
    await (page as unknown as { loadMore(event: Event): Promise<void> }).loadMore(event);
    await stable(fixture);
    expect(requestsApi.list).toHaveBeenLastCalledWith({ localityId: baner.id, cursor: first.id });
    expect(titles(element)).toEqual([first.title, second.title]);
    expect(target.complete).toHaveBeenCalled();
  });

  it('shows new requests when pulled down or opened again', async () => {
    let items = [first];
    const { fixture, element, page } = await render(() => of({ items, nextCursor: null }));
    items = [second, first];
    const { event, target } = ionicEvent('ionRefresh');
    await (page as unknown as { refresh(event: Event): Promise<void> }).refresh(event);
    await stable(fixture);
    expect(titles(element)).toEqual([second.title, first.title]);
    expect(target.complete).toHaveBeenCalled();

    items = [first];
    page.ionViewWillEnter(); // the first enter; the list just loaded
    page.ionViewWillEnter();
    await stable(fixture);
    expect(titles(element)).toEqual([first.title]);
  });

  it('keeps the list and says why when a refresh fails', async () => {
    let fail = false;
    const { fixture, element, page, toasts, m } = await render(() =>
      fail ? throwError(() => apiError('network', 0)) : of({ items: [first], nextCursor: null }),
    );
    fail = true;
    await (page as unknown as { refresh(event: Event): Promise<void> }).refresh(
      ionicEvent('ionRefresh').event,
    );
    await stable(fixture);
    expect(titles(element)).toEqual([first.title]);
    expect(toasts.create).toHaveBeenCalledWith(
      expect.objectContaining({ message: m.errors.networkShort }),
    );
  });

  it('follows a change of area', async () => {
    const { fixture, element, requestsApi } = await render(({ localityId }) =>
      of({ items: localityId === baner.id ? [first] : [second], nextCursor: null }),
    );
    await TestBed.inject(AreaStore).select({ city: pune, locality: vimanNagar });
    await stable(fixture);
    expect(requestsApi.list).toHaveBeenLastCalledWith({ localityId: vimanNagar.id });
    expect(titles(element)).toEqual([second.title]);
  });
});
