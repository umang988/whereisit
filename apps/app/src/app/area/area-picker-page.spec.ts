import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NavController } from '@ionic/angular/nav-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { GeoApi } from '@whereisit/api-client';
import { of } from 'rxjs';
import { registerIcons } from '../icons';
import { baner, banerArea, MemoryStorage, pune, vimanNagar } from '../testing/fixtures';
import { AreaPickerPage } from './area-picker-page';
import { AREA_STORAGE_KEY, AreaStore } from './area-store';
import { DeviceLocation, type DevicePosition } from './device-location';
import { KEY_VALUE_STORAGE } from './key-value-storage';

interface Options {
  mode?: 'first-run' | 'change' | 'pick';
  pickFor?: 'home' | 'request';
  next?: string;
  position?: DevicePosition;
}

async function render(options: Options = {}) {
  registerIcons();
  const storage = new MemoryStorage();
  const nav = { navigateRoot: vi.fn(async () => true), navigateBack: vi.fn(async () => true) };
  const device = { locate: vi.fn(async () => options.position ?? { kind: 'denied' as const }) };
  TestBed.configureTestingModule({
    imports: [AreaPickerPage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: NavController, useValue: nav },
      { provide: KEY_VALUE_STORAGE, useValue: storage },
      { provide: DeviceLocation, useValue: device },
      {
        provide: GeoApi,
        useValue: {
          cities: () => of([pune]),
          localities: () => of([baner, vimanNagar]),
          resolveLocality: () => of(baner),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(AreaPickerPage);
  fixture.componentRef.setInput('mode', options.mode ?? 'first-run');
  if (options.next) fixture.componentRef.setInput('next', options.next);
  if (options.pickFor) fixture.componentRef.setInput('pickFor', options.pickFor);
  await stable(fixture);
  return { fixture, nav, storage, element: fixture.nativeElement as HTMLElement };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
}

function items(element: HTMLElement): HTMLElement[] {
  return Array.from(element.querySelectorAll<HTMLElement>('ion-list ion-item'));
}

describe('AreaPickerPage', () => {
  it('asks which area, with the reason for using location, and lists the localities', async () => {
    const { element } = await render();
    expect(element.querySelector('ion-title')?.textContent).toContain('Choose your area');
    expect(element.textContent).toContain('Which area are you in?');
    expect(element.textContent).toContain('Used once to find your area. Never saved or shared.');
    expect(items(element).map((item) => item.textContent?.trim())).toEqual([
      'Baner',
      'Viman Nagar',
    ]);
    // No back button on first run: there is nowhere to go back to.
    expect(element.querySelector('ion-back-button')).toBeNull();
  });

  it('saves the chosen locality and continues where the person was going', async () => {
    const { element, nav, storage } = await render({ next: '/explore' });
    items(element)[1].click();
    await vi.waitFor(() => expect(nav.navigateRoot).toHaveBeenCalledWith('/explore'));
    expect(TestBed.inject(AreaStore).area()).toEqual({ city: pune, locality: vimanNagar });
    expect(storage.values.has(AREA_STORAGE_KEY)).toBe(true);
  });

  it('goes back to the previous tab when changing area', async () => {
    const { element, nav } = await render({ mode: 'change', next: '/profile' });
    expect(element.querySelector('ion-title')?.textContent).toContain('Change your area');
    expect(element.querySelector('ion-back-button')).not.toBeNull();
    items(element)[0].click();
    await vi.waitFor(() => expect(nav.navigateBack).toHaveBeenCalledWith('/profile'));
  });

  it('uses the device location when it is allowed', async () => {
    const { element, nav } = await render({
      position: { kind: 'found', point: { lat: 18.56, lng: 73.79 } },
    });
    element.querySelector<HTMLElement>('ion-button.locate')?.click();
    await vi.waitFor(() => expect(nav.navigateRoot).toHaveBeenCalledWith('/home'));
    expect(TestBed.inject(AreaStore).area()).toEqual(banerArea);
  });

  it('explains a refused location and keeps the list', async () => {
    const { fixture, element, nav } = await render({ position: { kind: 'denied' } });
    element.querySelector<HTMLElement>('ion-button.locate')?.click();
    await vi.waitFor(async () => {
      await stable(fixture);
      expect(element.querySelector('[role="status"].locate-status')?.textContent).toContain(
        'Location is off for WhereIsIt. Pick your area from the list.',
      );
    });
    expect(nav.navigateRoot).not.toHaveBeenCalled();
    expect(items(element)).toHaveLength(2);
  });

  it('says so when no area matches the search', async () => {
    const { fixture, element } = await render();
    const searchbar = element.querySelector('ion-searchbar') as HTMLElement;
    searchbar.dispatchEvent(new CustomEvent('ionInput', { detail: { value: 'kothrud' } }));
    await stable(fixture);
    expect(element.textContent).toContain('No area matches "kothrud".');
  });

  it('asks where to ask, when picking the area of a request', async () => {
    const { element } = await render({ mode: 'pick', pickFor: 'request' });
    expect(element.querySelector('ion-title')?.textContent).toContain('Where do you need it?');
    expect(element.textContent).toContain('Which area should we ask in?');
    expect(element.textContent).toContain('People who live near this area see your request.');
  });
});
