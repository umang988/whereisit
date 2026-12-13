import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiError, GeoApi } from '@whereisit/api-client';
import type { CityDto, LatLng, LocalityDto } from '@whereisit/shared-models';
import { type Observable, of, throwError } from 'rxjs';
import {
  bandra,
  baner,
  banerArea,
  MemoryStorage,
  mumbai,
  pune,
  vimanNagar,
} from '../testing/fixtures';
import { AreaPickerModel } from './area-picker-model';
import { AREA_STORAGE_KEY, AreaStore } from './area-store';
import { DeviceLocation, type DevicePosition } from './device-location';
import { KEY_VALUE_STORAGE } from './key-value-storage';

class FakeGeoApi {
  cityList: CityDto[] = [pune];
  citiesError: unknown = null;
  localitiesBySlug: Record<string, LocalityDto[]> = { pune: [baner, vimanNagar], mumbai: [bandra] };
  resolve: (point: LatLng) => Observable<LocalityDto> = () => of(baner);

  cities = vi.fn(() => (this.citiesError ? throwError(() => this.citiesError) : of(this.cityList)));
  localities = vi.fn((slug: string) => of(this.localitiesBySlug[slug] ?? []));
  resolveLocality = vi.fn((point: LatLng) => this.resolve(point));
}

class FakeDeviceLocation {
  position: DevicePosition = { kind: 'found', point: { lat: 18.56, lng: 73.79 } };
  locate = vi.fn(async () => this.position);
}

async function setUp(
  options: {
    saved?: object;
    configure?: (geo: FakeGeoApi, device: FakeDeviceLocation) => void;
  } = {},
) {
  const geo = new FakeGeoApi();
  const device = new FakeDeviceLocation();
  options.configure?.(geo, device);
  const storage = new MemoryStorage(
    options.saved ? { [AREA_STORAGE_KEY]: JSON.stringify(options.saved) } : {},
  );
  TestBed.configureTestingModule({
    providers: [
      AreaPickerModel,
      { provide: GeoApi, useValue: geo },
      { provide: DeviceLocation, useValue: device },
      { provide: KEY_VALUE_STORAGE, useValue: storage },
    ],
  });
  await TestBed.inject(AreaStore).ready();
  const model = TestBed.inject(AreaPickerModel);
  await settle();
  return { model, geo, device };
}

/** Lets resources load and signals settle. */
async function settle() {
  await TestBed.inject(ApplicationRef).whenStable();
}

describe('AreaPickerModel', () => {
  it('goes straight to the localities when only one city is open', async () => {
    const { model, geo } = await setUp();
    expect(model.view()).toBe('choose-locality');
    expect(model.city()).toEqual(pune);
    expect(model.canChangeCity()).toBe(false);
    expect(geo.localities).toHaveBeenCalledWith('pune');
    expect(model.matchingLocalities()).toEqual([baner, vimanNagar]);
  });

  it('asks for a city first when several are open', async () => {
    const { model } = await setUp({ configure: (geo) => (geo.cityList = [mumbai, pune]) });
    expect(model.view()).toBe('choose-city');

    model.chooseCity(mumbai);
    await settle();
    expect(model.view()).toBe('choose-locality');
    expect(model.matchingLocalities()).toEqual([bandra]);
    expect(model.canChangeCity()).toBe(true);

    model.changeCity();
    expect(model.view()).toBe('choose-city');
  });

  it('opens on the saved city and marks the saved locality', async () => {
    const { model } = await setUp({
      saved: banerArea,
      configure: (geo) => (geo.cityList = [mumbai, pune]),
    });
    expect(model.view()).toBe('choose-locality');
    expect(model.city()).toEqual(pune);
    expect(model.selectedLocalityId()).toBe(baner.id);
  });

  it('filters localities ignoring case, accents and spaces around the query', async () => {
    const { model } = await setUp();
    model.query.set('  VIMAN ');
    expect(model.matchingLocalities()).toEqual([vimanNagar]);
    model.query.set('bāner');
    expect(model.matchingLocalities()).toEqual([baner]);
    model.query.set('kothrud');
    expect(model.matchingLocalities()).toEqual([]);
  });

  it('shows the empty state when no city is open', async () => {
    const { model } = await setUp({ configure: (geo) => (geo.cityList = []) });
    expect(model.view()).toBe('no-cities');
  });

  it('shows an error, then recovers on retry', async () => {
    const { model, geo } = await setUp({
      configure: (geo) => (geo.citiesError = new ApiError('network', 0, 'offline')),
    });
    expect(model.view()).toBe('error');

    geo.citiesError = null;
    model.cities.reload();
    await settle();
    expect(model.view()).toBe('choose-locality');
  });

  describe('locate', () => {
    it('finds the area from the device location', async () => {
      const { model, geo } = await setUp();
      const area = await model.locate();
      expect(area).toEqual(banerArea);
      expect(geo.resolveLocality).toHaveBeenCalledWith({ lat: 18.56, lng: 73.79 });
      expect(model.locateOutcome()).toBeNull();
      expect(model.locating()).toBe(false);
    });

    it('can find a locality in another open city', async () => {
      const { model } = await setUp({
        configure: (geo) => {
          geo.cityList = [mumbai, pune];
          geo.resolve = () => of(bandra);
        },
      });
      expect(await model.locate()).toEqual({ city: mumbai, locality: bandra });
    });

    it.each([
      [{ kind: 'denied' } as const, 'denied'],
      [{ kind: 'off' } as const, 'off'],
      [{ kind: 'unavailable' } as const, 'unavailable'],
    ])('explains a device result of %j', async (position, outcome) => {
      const { model, geo } = await setUp({
        configure: (_geo, device) => (device.position = position),
      });
      expect(await model.locate()).toBeNull();
      expect(model.locateOutcome()).toBe(outcome);
      expect(geo.resolveLocality).not.toHaveBeenCalled();
    });

    it.each([
      [new ApiError('not-found', 404, 'Not covered'), 'not-covered'],
      [new ApiError('network', 0, 'offline'), 'network'],
      [new ApiError('server', 500, 'boom'), 'unavailable'],
    ])('explains an API failure %#', async (error, outcome) => {
      const { model } = await setUp({
        configure: (geo) => (geo.resolve = () => throwError(() => error)),
      });
      expect(await model.locate()).toBeNull();
      expect(model.locateOutcome()).toBe(outcome);
    });

    it('treats a locality in a city that is not open as not covered', async () => {
      const { model } = await setUp({ configure: (geo) => (geo.resolve = () => of(bandra)) });
      expect(await model.locate()).toBeNull();
      expect(model.locateOutcome()).toBe('not-covered');
    });

    it('shows progress while locating', async () => {
      let finish: (position: DevicePosition) => void = () => undefined;
      const { model, device } = await setUp();
      device.locate.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
      const pending = model.locate();
      expect(model.locating()).toBe(true);
      finish({ kind: 'denied' });
      await pending;
      expect(model.locating()).toBe(false);
    });
  });
});
