import { ApplicationRef, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { ModalController } from '@ionic/angular/modal-controller';
import { NavController } from '@ionic/angular/nav-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { ToastController } from '@ionic/angular/toast-controller';
import { ApiError, CatalogApi, GeoApi, PlacesApi } from '@whereisit/api-client';
import type {
  CategoryDto,
  CreatePlaceRequest,
  GeoSearchResultDto,
  LatLng,
  PlaceDto,
  SimilarPlaceDto,
} from '@whereisit/shared-models';
import { type Observable, of, throwError } from 'rxjs';
import { AREA_STORAGE_KEY, AreaStore } from '../area/area-store';
import { DeviceLocation, type PrecisePosition } from '../area/device-location';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { AuthGate } from '../auth/auth-gate';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import { MapLibreLoader } from '../map/maplibre-loader';
import { PinMap } from '../map/pin-map';
import { PhotoUploader } from '../media/photo-uploader';
import {
  apiError,
  baner,
  banerArea,
  lakshmiTailors,
  MemoryStorage,
  plumbing,
  similarLakshmi,
  tailoring,
} from '../testing/fixtures';
import { AddPlacePage, placePhoneE164, SIMILAR_CHECK_DELAY_MS } from './add-place-page';

const PIN: LatLng = { lat: 18.5598, lng: 73.7874 };

async function render(
  options: {
    mode?: 'page' | 'pick';
    similar?: SimilarPlaceDto[];
    categories?: () => Observable<CategoryDto[]>;
  } = {},
) {
  registerIcons();
  const storage = new MemoryStorage({ [AREA_STORAGE_KEY]: JSON.stringify(banerArea) });
  const placesApi = {
    create: vi.fn<(request: CreatePlaceRequest) => Observable<PlaceDto>>(() =>
      of(lakshmiTailors({ id: '0193a000-0000-7000-8000-0000000000b9' })),
    ),
    similar: vi.fn(() => of(options.similar ?? [])),
  };
  const geoApi = {
    search: vi.fn<(query: string, city: string) => Observable<GeoSearchResultDto[]>>(() =>
      of([{ label: 'Baner', detail: 'Pune', point: baner.centroid }]),
    ),
  };
  const gate = { requireVerifiedPhone: vi.fn(async () => true) };
  const location = {
    locatePrecise: vi.fn<() => Promise<PrecisePosition>>(async () => ({
      kind: 'found',
      point: PIN,
      accuracyMeters: 8,
    })),
  };
  const nav = { navigateForward: vi.fn(async () => true) };
  const toasts = { create: vi.fn(async () => ({ present: vi.fn(async () => undefined) })) };
  const modals = { dismiss: vi.fn(async () => true) };
  TestBed.configureTestingModule({
    imports: [AddPlacePage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: KEY_VALUE_STORAGE, useValue: storage },
      {
        provide: CatalogApi,
        useValue: { categories: vi.fn(options.categories ?? (() => of([tailoring, plumbing]))) },
      },
      { provide: PlacesApi, useValue: placesApi },
      { provide: GeoApi, useValue: geoApi },
      { provide: Session, useValue: { signedIn: signal(true) } },
      { provide: AuthGate, useValue: gate },
      { provide: DeviceLocation, useValue: location },
      {
        provide: PhotoUploader,
        useValue: { prepare: async (blob: Blob) => blob, upload: vi.fn() },
      },
      // No WebGL here: the map shows that it couldn't load, and the pin still moves.
      { provide: MapLibreLoader, useValue: { load: () => Promise.reject(new Error('No WebGL')) } },
      { provide: NavController, useValue: nav },
      { provide: ToastController, useValue: toasts },
      { provide: ModalController, useValue: modals },
    ],
  });
  await TestBed.inject(AreaStore).ready();
  const fixture = TestBed.createComponent(AddPlacePage);
  if (options.mode) fixture.componentRef.setInput('mode', options.mode);
  await stable(fixture);
  const element = fixture.nativeElement as HTMLElement;
  const m = TestBed.inject(MESSAGES);
  return { fixture, element, m, placesApi, geoApi, gate, location, nav, toasts, modals };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
  fixture.detectChanges();
  await fixture.whenStable();
}

function emit(element: Element | null, event: string, value: unknown) {
  if (!element) throw new Error(`Nothing to send ${event} to`);
  element.dispatchEvent(new CustomEvent(event, { detail: { value }, bubbles: true }));
}

function click(element: HTMLElement, selector: string) {
  const target = element.querySelector<HTMLElement>(selector);
  if (!target) throw new Error(`Nothing matches ${selector}`);
  target.click();
}

/** The person moves the map so the pin is on `point`. */
function movePin(fixture: ComponentFixture<AddPlacePage>, point: LatLng) {
  const map = fixture.debugElement.query(By.directive(PinMap)).componentInstance as PinMap;
  map.moved.emit(point);
}

function add(element: HTMLElement) {
  click(element, 'ion-footer ion-button');
}

function fieldErrors(element: HTMLElement): string[] {
  return [...element.querySelectorAll('.field-error')]
    .map((node) => node.textContent?.trim() ?? '')
    .filter(Boolean);
}

describe('AddPlacePage', () => {
  it('suggests the category from the name, and asks for the pin before adding', async () => {
    const { fixture, element, m, placesApi, gate } = await render();
    emit(element.querySelector('ion-input.name'), 'ionInput', 'Lakshmi Tailors');
    await stable(fixture);
    expect((element.querySelector('ion-select') as HTMLIonSelectElement).value).toBe(tailoring.id);
    expect(element.textContent).toContain(m.addPlace.categorySuggested);
    expect(element.textContent).toContain(m.addPlace.mapHelp);

    add(element);
    await stable(fixture);
    expect(fieldErrors(element)).toContain(m.addPlace.errors.pin);
    expect(gate.requireVerifiedPhone).not.toHaveBeenCalled();
    expect(placesApi.create).not.toHaveBeenCalled();
  });

  it('adds a place with its details after the phone check, then opens it', async () => {
    const { fixture, element, m, placesApi, gate, nav, toasts } = await render();
    emit(element.querySelector('ion-input.name'), 'ionInput', 'Lakshmi Tailors');
    movePin(fixture, PIN);
    emit(element.querySelector('ion-textarea.address'), 'ionInput', 'Shop 4, opposite the bus stop');
    emit(element.querySelector('ion-input.phone'), 'ionInput', '020 2567 8901');
    click(element, 'ion-button.add-hours');
    await stable(fixture);
    emit(element.querySelector('ion-input.opens'), 'ionInput', '10:00');
    emit(element.querySelector('ion-input.closes'), 'ionInput', '20:30');
    click(element, 'button.day[aria-label="Sunday"]');
    await stable(fixture);
    expect(element.querySelector('button.day[aria-label="Sunday"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(element.textContent).toContain(m.addPlace.pinPlaced);

    add(element);
    await stable(fixture);
    expect(gate.requireVerifiedPhone).toHaveBeenCalledWith('addPlace');
    expect(placesApi.create).toHaveBeenCalledWith({
      clientRef: expect.any(String),
      name: 'Lakshmi Tailors',
      categoryId: tailoring.id,
      location: PIN,
      addressText: 'Shop 4, opposite the bus stop',
      phone: '+912025678901',
      hours: { opens: '10:00', closes: '20:30', closedDays: ['sun'] },
      photoId: null,
      notDuplicateOf: [],
    });
    expect(nav.navigateForward).toHaveBeenCalledWith(['/places', '0193a000-0000-7000-8000-0000000000b9'], {
      replaceUrl: true,
    });
    expect(toasts.create).toHaveBeenCalledWith(expect.objectContaining({ message: m.addPlace.added }));
  });

  it('offers a similar place nearby once the name and pin settle, and opens it', async () => {
    const { fixture, element, m, placesApi, nav } = await render({ similar: [similarLakshmi()] });
    emit(element.querySelector('ion-input.name'), 'ionInput', 'Laxmi Tailors');
    movePin(fixture, PIN);
    await stable(fixture);
    expect(placesApi.similar).not.toHaveBeenCalled();

    await new Promise((resolve) => setTimeout(resolve, SIMILAR_CHECK_DELAY_MS + 50));
    await stable(fixture);
    expect(placesApi.similar).toHaveBeenCalledWith({ name: 'Laxmi Tailors', lat: PIN.lat, lng: PIN.lng });
    const similar = element.querySelector('section.similar')?.textContent ?? '';
    expect(similar).toContain(m.addPlace.similarTitle);
    expect(similar).toContain('Lakshmi Tailors');
    expect(similar).toContain('Tailoring and alterations · 60 m away');
    expect(m.addPlace.similarMeta('Tailoring and alterations', 0)).toBe(
      'Tailoring and alterations · right by the pin',
    );

    // Adding waits for an answer to "Is it one of these?".
    add(element);
    await stable(fixture);
    expect(placesApi.create).not.toHaveBeenCalled();
    expect(fieldErrors(element)).toContain(m.addPlace.errors.duplicate);

    click(element, 'ion-button.use-this');
    await stable(fixture);
    expect(nav.navigateForward).toHaveBeenCalledWith(['/places', similarLakshmi().id], {
      replaceUrl: true,
    });
  });

  it('shows the similar places the API found, and adds anyway once told they are different', async () => {
    const { fixture, element, m, placesApi } = await render();
    placesApi.create.mockReturnValueOnce(
      throwError(
        () =>
          new ApiError('other', 409, 'similar', [], {
            statusCode: 409,
            code: 'possible_duplicate',
            candidates: [similarLakshmi()],
          }),
      ),
    );
    emit(element.querySelector('ion-input.name'), 'ionInput', 'Laxmi Tailors');
    movePin(fixture, PIN);
    add(element);
    await stable(fixture);
    expect(element.querySelector('section.similar')?.textContent).toContain('Lakshmi Tailors');
    expect(fieldErrors(element)).toContain(m.addPlace.errors.duplicate);

    click(element, 'ion-button.different');
    await stable(fixture);
    expect(element.querySelector('section.similar')).toBeNull();
    add(element);
    await stable(fixture);
    expect(placesApi.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ notDuplicateOf: [similarLakshmi().id] }),
    );
  });

  it('puts the pin where the person is, and says when the fix is only approximate', async () => {
    const { fixture, element, m, location } = await render();
    click(element, 'ion-button.locate');
    await stable(fixture);
    expect(element.textContent).toContain(m.addPlace.pinPlaced);

    location.locatePrecise.mockResolvedValueOnce({ kind: 'found', point: PIN, accuracyMeters: 1500 });
    click(element, 'ion-button.locate');
    await stable(fixture);
    expect(element.textContent).toContain(m.addPlace.approximate);

    location.locatePrecise.mockResolvedValueOnce({ kind: 'denied' });
    click(element, 'ion-button.locate');
    await stable(fixture);
    expect(fieldErrors(element)).toContain(m.addPlace.locate.denied);

    // Placing the pin another way answers it.
    movePin(fixture, PIN);
    await stable(fixture);
    expect(fieldErrors(element)).not.toContain(m.addPlace.locate.denied);
  });

  it('moves the map to an area found by search, leaving the pin to the person', async () => {
    const { fixture, element, m, geoApi, placesApi } = await render();
    const map = fixture.debugElement.query(By.directive(PinMap)).componentInstance as PinMap;
    map.state.set('ready');
    const showArea = vi.spyOn(map, 'showArea');
    emit(element.querySelector('ion-input.name'), 'ionInput', 'Lakshmi Tailors');
    click(element, 'ion-button.open-search');
    await stable(fixture);
    emit(element.querySelector('ion-input.search-input'), 'ionInput', 'Baner Road');
    element.querySelector('form.search')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await stable(fixture);
    expect(geoApi.search).toHaveBeenCalledWith('Baner Road', 'pune');

    click(element, '.results ion-item');
    await stable(fixture);
    expect(showArea).toHaveBeenCalledWith(baner.centroid, 15);
    expect(element.querySelector('form.search')).toBeNull();
    expect(element.textContent).toContain(m.addPlace.afterSearch);
    add(element);
    await stable(fixture);
    expect(fieldErrors(element)).toContain(m.addPlace.errors.pin);
    expect(placesApi.create).not.toHaveBeenCalled();

    movePin(fixture, PIN);
    await stable(fixture);
    expect(element.textContent).toContain(m.addPlace.pinPlaced);
  });

  it("puts the pin in the middle of the area when the map couldn't load", async () => {
    const { fixture, element, m, geoApi, placesApi } = await render();
    emit(element.querySelector('ion-input.name'), 'ionInput', 'Lakshmi Tailors');
    click(element, 'ion-button.open-search');
    await stable(fixture);
    emit(element.querySelector('ion-input.search-input'), 'ionInput', 'Baner');
    element.querySelector('form.search')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await stable(fixture);
    click(element, '.results ion-item');
    await stable(fixture);
    expect(element.textContent).toContain(m.addPlace.areaOnly('Baner'));
    add(element);
    await stable(fixture);
    expect(placesApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ location: baner.centroid }),
    );

    geoApi.search.mockReturnValueOnce(of([]));
    click(element, 'ion-button.open-search');
    await stable(fixture);
    emit(element.querySelector('ion-input.search-input'), 'ionInput', 'Atlantis');
    element.querySelector('form.search')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await stable(fixture);
    expect(element.textContent).toContain(m.addPlace.searchNone('Atlantis'));
  });

  it('checks the phone and the hours before sending anything', async () => {
    const { fixture, element, m, placesApi } = await render();
    emit(element.querySelector('ion-input.name'), 'ionInput', 'Lakshmi Tailors');
    movePin(fixture, PIN);
    emit(element.querySelector('ion-input.phone'), 'ionInput', '2567 8901');
    click(element, 'ion-button.add-hours');
    await stable(fixture);
    emit(element.querySelector('ion-input.opens'), 'ionInput', '10:00');
    add(element);
    await stable(fixture);
    expect(fieldErrors(element)).toEqual(
      expect.arrayContaining([m.addPlace.errors.phone, m.addPlace.errors.hours]),
    );
    expect(placesApi.create).not.toHaveBeenCalled();
  });

  it('adds nothing when the person stops at sign-in or the phone check', async () => {
    const { fixture, element, placesApi, gate } = await render();
    gate.requireVerifiedPhone.mockResolvedValueOnce(false);
    emit(element.querySelector('ion-input.name'), 'ionInput', 'Lakshmi Tailors');
    movePin(fixture, PIN);
    add(element);
    await stable(fixture);
    expect(placesApi.create).not.toHaveBeenCalled();
  });

  it('points at the field the API refused', async () => {
    const { fixture, element, m, placesApi } = await render();
    emit(element.querySelector('ion-input.name'), 'ionInput', 'Lakshmi Tailors');
    movePin(fixture, PIN);

    placesApi.create.mockReturnValueOnce(
      throwError(() => new ApiError('invalid', 400, 'outside', [], { code: 'outside_area' })),
    );
    add(element);
    await stable(fixture);
    expect(fieldErrors(element)).toContain(m.addPlace.errors.outsideArea);

    placesApi.create.mockReturnValueOnce(
      throwError(
        () =>
          new ApiError('invalid', 400, 'rude', [{ path: 'name', message: 'Remove the offensive words' }], {
            code: 'content_not_allowed',
          }),
      ),
    );
    add(element);
    await stable(fixture);
    expect(fieldErrors(element)).toContain(m.addPlace.errors.offensive);

    placesApi.create.mockReturnValueOnce(
      throwError(() => new ApiError('rate-limited', 429, 'slow down', [], { retryAfterSeconds: 1800 })),
    );
    add(element);
    await stable(fixture);
    expect(fieldErrors(element)).toContain(m.addPlace.errors.tooMany(1800));
  });

  it('offers to load the categories again when they fail', async () => {
    const { fixture, element, m } = await render({
      categories: () => throwError(() => apiError('network', 0)),
    });
    expect(element.querySelector('wi-error-state')?.textContent).toContain(m.errors.network.title);
    expect(element.querySelector('ion-select')).toBeNull();

    const catalog = TestBed.inject(CatalogApi) as unknown as { categories: ReturnType<typeof vi.fn> };
    catalog.categories.mockReturnValueOnce(of([tailoring, plumbing]));
    element.querySelector<HTMLElement>('wi-error-state ion-button')?.click();
    await stable(fixture);
    expect(element.querySelector('wi-error-state')).toBeNull();
    expect(element.querySelector('ion-select')).not.toBeNull();
  });

  it('closes with the new place when opened over another screen', async () => {
    const { fixture, element, modals, nav } = await render({ mode: 'pick' });
    emit(element.querySelector('ion-input.name'), 'ionInput', 'Lakshmi Tailors');
    movePin(fixture, PIN);
    add(element);
    await stable(fixture);
    expect(modals.dismiss).toHaveBeenCalledWith(
      expect.objectContaining({ id: '0193a000-0000-7000-8000-0000000000b9' }),
      'picked',
    );
    expect(nav.navigateForward).not.toHaveBeenCalled();
  });
});

describe('placePhoneE164', () => {
  it.each([
    ['98765 43210', '+919876543210'],
    ['020 2567 8901', '+912025678901'],
    ['+91 20 2567 8901', '+912025678901'],
    ['2567 8901', null],
    ['1800 123 4567', null],
  ])('reads %j as %s', (typed, expected) => {
    expect(placePhoneE164(typed)).toBe(expected);
  });
});
