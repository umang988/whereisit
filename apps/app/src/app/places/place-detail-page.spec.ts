import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NavController } from '@ionic/angular/nav-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { PlacesApi } from '@whereisit/api-client';
import type { PlaceDto } from '@whereisit/shared-models';
import { type Observable, of, throwError } from 'rxjs';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import { MapLibreLoader } from '../map/maplibre-loader';
import { apiError, lakshmiTailors } from '../testing/fixtures';
import { directionsUrl, PlaceDetailPage } from './place-detail-page';

async function render(answer: () => Observable<PlaceDto>) {
  registerIcons();
  const placesApi = { byId: vi.fn(answer) };
  const nav = { navigateForward: vi.fn(async () => true) };
  TestBed.configureTestingModule({
    imports: [PlaceDetailPage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: PlacesApi, useValue: placesApi },
      { provide: NavController, useValue: nav },
      { provide: MapLibreLoader, useValue: { load: () => Promise.reject(new Error('No WebGL')) } },
    ],
    deferBlockBehavior: DeferBlockBehavior.Manual,
  });
  const fixture = TestBed.createComponent(PlaceDetailPage);
  fixture.componentRef.setInput('id', lakshmiTailors().id);
  await stable(fixture);
  return {
    fixture,
    placesApi,
    nav,
    element: fixture.nativeElement as HTMLElement,
    m: TestBed.inject(MESSAGES),
  };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
}

describe('PlaceDetailPage', () => {
  it('shows the place, how to reach it and when it was last checked', async () => {
    const { fixture, element, placesApi, m } = await render(() => of(lakshmiTailors()));
    expect(placesApi.byId).toHaveBeenCalledWith(lakshmiTailors().id);
    expect(element.querySelector('h2.name')?.textContent).toContain('Lakshmi Tailors');
    expect(element.querySelector('.meta')?.textContent).toContain(
      'Tailoring and alterations · Baner, Pune',
    );
    expect(element.querySelector('.confirmations')?.textContent).toContain('Not confirmed yet');

    const [call, directions] = [...element.querySelectorAll<HTMLIonButtonElement>('.actions ion-button')];
    expect(call.href).toBe('tel:+912025678901');
    expect(directions.href).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=18.5594,73.7871',
    );
    expect(directions.target).toBe('_blank');

    const details = element.querySelector('.details')?.textContent ?? '';
    expect(details).toContain('Shop 4, opposite the bus stop');
    expect(element.querySelector('.details a')?.textContent).toBe('+91 20 2567 8901');
    expect(details).toContain(m.place.hoursOpen('10:00', '20:30'));
    expect(details).toMatch(/10:00\sam to 8:30\spm/);
    expect(details).toContain('Closed on Sunday');
    expect(element.querySelector('.checked')?.textContent).toContain(
      'Added by the community · last checked',
    );
    expect(element.textContent).toContain(m.place.noQuotes);
    expect(element.querySelector('.closed')).toBeNull();

    // The map waits until it scrolls into view, then says when it can't load.
    expect(element.querySelector('.map-placeholder')).not.toBeNull();
    const [map] = await fixture.getDeferBlocks();
    await map.render(DeferBlockState.Complete);
    await stable(fixture);
    expect(element.querySelector('wi-pin-map [role="img"]')?.getAttribute('aria-label')).toBe(
      'Map showing where Lakshmi Tailors is',
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector('wi-pin-map')?.textContent).toContain(m.map.failed);
    });
  });

  it('leaves out what the place does not have', async () => {
    const { element, m } = await render(() =>
      of(lakshmiTailors({ phone: null, addressText: null, hours: null, confirmationsCount: 3 })),
    );
    expect(element.querySelectorAll('.actions ion-button')).toHaveLength(1);
    expect(element.querySelector('.details')?.children).toHaveLength(0);
    expect(element.textContent).not.toContain(m.place.hours);
    expect(element.querySelector('.confirmations')?.textContent).toContain('Confirmed by 3 people');
  });

  it('says every day when the place has no closed days', async () => {
    const { element } = await render(() =>
      of(lakshmiTailors({ hours: { opens: '09:00', closes: '21:00', closedDays: [] } })),
    );
    expect(element.querySelector('.details')?.textContent).toContain('Open every day');
  });

  it('warns that a place was reported closed', async () => {
    const { element, m } = await render(() => of(lakshmiTailors({ status: 'closed' })));
    expect(element.querySelector('.closed')?.textContent).toContain(m.place.closed);
    expect(element.querySelector('.closed')?.textContent).toContain(m.place.closedMessage);
  });

  it('opens the place a merged place was folded into', async () => {
    const target = '0193a000-0000-7000-8000-0000000000b2';
    const { element, nav } = await render(() =>
      of(lakshmiTailors({ status: 'merged', mergedIntoId: target })),
    );
    expect(nav.navigateForward).toHaveBeenCalledWith(['/places', target], { replaceUrl: true });
    expect(element.querySelector('h2.name')).toBeNull();
  });

  it('says a removed or unknown place is not there', async () => {
    const { element, m } = await render(() => throwError(() => apiError('not-found', 404)));
    expect(element.textContent).toContain(m.place.notFound.title);
    expect(element.textContent).toContain(m.place.backToExplore);
  });

  it('offers to try again when the place could not load', async () => {
    const { fixture, element, placesApi } = await render(() =>
      throwError(() => apiError('network', 0)),
    );
    expect(element.querySelector('wi-error-state')).not.toBeNull();
    placesApi.byId.mockReturnValueOnce(of(lakshmiTailors()));
    element.querySelector<HTMLElement>('wi-error-state ion-button')?.click();
    await stable(fixture);
    expect(element.querySelector('h2.name')?.textContent).toContain('Lakshmi Tailors');
  });
});

describe('directionsUrl', () => {
  const point = { lat: 18.5594, lng: 73.7871 };

  it('opens the Android maps chooser, Apple Maps or Google Maps', () => {
    expect(directionsUrl(point, 'Lakshmi Tailors', 'android')).toBe(
      'geo:0,0?q=18.5594,73.7871(Lakshmi%20Tailors)',
    );
    expect(directionsUrl(point, 'Lakshmi Tailors', 'ios')).toBe(
      'https://maps.apple.com/?daddr=18.5594,73.7871&q=Lakshmi%20Tailors',
    );
    expect(directionsUrl(point, 'Lakshmi Tailors', 'web')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=18.5594,73.7871',
    );
  });
});
