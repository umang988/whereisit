import { ApplicationRef, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ModalController } from '@ionic/angular/modal-controller';
import { NavController } from '@ionic/angular/nav-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { ToastController } from '@ionic/angular/toast-controller';
import { FeedApi } from '@whereisit/api-client';
import type { FeedItemDto, FeedPageDto, FeedQuery, MeDto } from '@whereisit/shared-models';
import { type Observable, of, throwError } from 'rxjs';
import { AREA_STORAGE_KEY, AreaStore } from '../area/area-store';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import {
  apiError,
  asha,
  baner,
  banerArea,
  blazerRequest,
  MemoryStorage,
  pune,
  tailoring,
  vimanNagar,
} from '../testing/fixtures';
import { FEED_CATEGORIES_KEY, FeedCategories } from './feed-categories';
import { HomePage, WIDER_RADIUS_KM } from './home-page';

const first: FeedItemDto = { ...blazerRequest(), distanceMeters: 0 };
const second: FeedItemDto = {
  ...blazerRequest({
    id: '0193a000-0000-7000-8000-0000000000f0',
    title: 'Where to get a gas cylinder quickly?',
    photo: null,
    category: null,
    area: { city: pune, locality: vimanNagar },
    suggestionsCount: 2,
    author: { ...blazerRequest().author, id: '0193a000-0000-7000-8000-0000000000a9' },
  }),
  distanceMeters: 13_400,
};

const everywhere = { localityId: baner.id, radiusKm: 5, categoryIds: [] };

async function render(
  list: (query: FeedQuery) => Observable<FeedPageDto>,
  options: { me?: MeDto | null; saved?: Record<string, string>; picked?: unknown } = {},
) {
  registerIcons();
  const feedApi = { list: vi.fn(list) };
  const toasts = { create: vi.fn(async () => ({ present: vi.fn(async () => undefined) })) };
  const modal = {
    present: vi.fn(async () => undefined),
    onDidDismiss: vi.fn(async () => ({ data: options.picked, role: 'done' })),
  };
  const modals = { create: vi.fn(async () => modal) };
  const storage = new MemoryStorage({
    [AREA_STORAGE_KEY]: JSON.stringify(banerArea),
    ...options.saved,
  });
  TestBed.configureTestingModule({
    imports: [HomePage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: FeedApi, useValue: feedApi },
      { provide: Session, useValue: { user: signal(options.me ?? null) } },
      { provide: NavController, useValue: { navigateForward: vi.fn(async () => true) } },
      { provide: ModalController, useValue: modals },
      { provide: ToastController, useValue: toasts },
      { provide: KEY_VALUE_STORAGE, useValue: storage },
    ],
  });
  await TestBed.inject(AreaStore).ready();
  await TestBed.inject(FeedCategories).ready();
  const fixture = TestBed.createComponent(HomePage);
  await stable(fixture);
  return {
    fixture,
    feedApi,
    modals,
    storage,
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

function click(element: HTMLElement, label: string) {
  const button = Array.from(element.querySelectorAll<HTMLElement>('ion-button')).find(
    (b) => b.textContent?.trim() === label,
  );
  if (!button) throw new Error(`No button "${label}"`);
  button.click();
}

/** Text as read out, without the template's line breaks. */
function text(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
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
  it('lists requests near the area being browsed, in the order the feed gives', async () => {
    const { element, feedApi } = await render(() => of({ items: [first, second], nextCursor: null }));
    expect(feedApi.list).toHaveBeenCalledWith(everywhere);
    expect(element.querySelector('.list-heading')?.textContent).toContain('Requests near Baner');
    expect(titles(element)).toEqual([first.title, second.title]);
    const [nearby, farther] = Array.from(element.querySelectorAll('ion-item'));
    expect(text(nearby)).toContain('Baner · 1 h ago · Needed this week');
    expect(text(nearby)).toContain('Tailoring and alterations · No suggestions yet');
    expect(nearby.querySelector('ion-thumbnail img')?.getAttribute('alt')).toBe('');
    // Another area says how far it is; the count says it has help already.
    expect(text(farther)).toContain('Viman Nagar · 13 km · 1 h ago');
    expect(text(farther)).toContain('2 suggestions');
    expect(element.textContent).not.toContain('Your request');
  });

  it('marks the requests the person asked', async () => {
    const { element } = await render(() => of({ items: [first, second], nextCursor: null }), {
      me: asha,
    });
    const [mine, theirs] = Array.from(element.querySelectorAll('ion-item'));
    expect(mine.textContent).toContain('Your request');
    expect(theirs.textContent).not.toContain('Your request');
  });

  it('invites a request, or a wider look, when nothing is open nearby', async () => {
    const { fixture, element, feedApi, m } = await render(({ radiusKm }) =>
      of({ items: radiusKm === WIDER_RADIUS_KM ? [second] : [], nextCursor: null }),
    );
    expect(element.textContent).toContain(m.home.emptyTitle);
    expect(element.textContent).toContain(m.home.ask);
    click(element, m.home.wider);
    await stable(fixture);
    expect(feedApi.list).toHaveBeenLastCalledWith({ ...everywhere, radiusKm: WIDER_RADIUS_KM });
    expect(titles(element)).toEqual([second.title]);
  });

  it('shows the categories the person knows, and all of them again on request', async () => {
    const saved = { [FEED_CATEGORIES_KEY]: JSON.stringify([{ id: tailoring.id, name: 'Tailoring' }]) };
    const { fixture, element, feedApi, storage, m } = await render(
      ({ categoryIds }) => of({ items: categoryIds?.length ? [] : [first], nextCursor: null }),
      { saved },
    );
    expect(feedApi.list).toHaveBeenCalledWith({ ...everywhere, categoryIds: [tailoring.id] });
    expect(element.querySelector('.categories')?.textContent).toContain('Tailoring');
    expect(element.textContent).toContain(m.home.emptyFilteredTitle);
    click(element, m.home.showAll);
    await stable(fixture);
    expect(feedApi.list).toHaveBeenLastCalledWith(everywhere);
    expect(titles(element)).toEqual([first.title]);
    expect(element.querySelector('.categories')?.textContent).toContain(m.home.categoriesAll);
    expect(await storage.get(FEED_CATEGORIES_KEY)).toBeNull();
  });

  it('narrows the feed to the categories chosen, and keeps the choice on the device', async () => {
    const picked = [
      { id: tailoring.id, name: 'Tailoring' },
      { id: '0193a000-0000-7000-8000-0000000000c2', name: 'Plumbing' },
    ];
    const { fixture, element, feedApi, modals, storage } = await render(
      () => of({ items: [first], nextCursor: null }),
      { picked },
    );
    element.querySelector<HTMLElement>('.categories')?.click();
    await vi.waitFor(() => expect(modals.create).toHaveBeenCalled());
    await stable(fixture);
    expect(modals.create).toHaveBeenCalledWith(
      expect.objectContaining({ componentProps: { selected: [] } }),
    );
    expect(feedApi.list).toHaveBeenLastCalledWith({
      ...everywhere,
      categoryIds: picked.map((c) => c.id),
    });
    expect(element.querySelector('.categories')?.textContent).toContain('Tailoring and 1 more');
    expect(JSON.parse((await storage.get(FEED_CATEGORIES_KEY)) ?? '[]')).toEqual(picked);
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
    const { fixture, element, feedApi, page } = await render(({ cursor }) =>
      of(cursor ? { items: [second], nextCursor: null } : { items: [first], nextCursor: `0.${first.id}` }),
    );
    const { event, target } = ionicEvent('ionInfinite');
    await (page as unknown as { loadMore(event: Event): Promise<void> }).loadMore(event);
    await stable(fixture);
    expect(feedApi.list).toHaveBeenLastCalledWith({ ...everywhere, cursor: `0.${first.id}` });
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

  it('follows a change of area, starting nearby again', async () => {
    const { fixture, element, feedApi, m } = await render(({ localityId }) =>
      of({ items: localityId === baner.id ? [] : [second], nextCursor: null }),
    );
    click(element, m.home.wider);
    await stable(fixture);
    await TestBed.inject(AreaStore).select({ city: pune, locality: vimanNagar });
    await stable(fixture);
    expect(feedApi.list).toHaveBeenLastCalledWith({ ...everywhere, localityId: vimanNagar.id });
    expect(titles(element)).toEqual([second.title]);
    // In its own area, a request needs no distance.
    expect(text(element.querySelector('ion-item'))).toContain('Viman Nagar · 1 h ago');
  });
});
