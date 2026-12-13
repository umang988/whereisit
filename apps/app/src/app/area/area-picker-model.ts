import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { apiErrorKind, GeoApi } from '@whereisit/api-client';
import type { CityDto, LocalityDto } from '@whereisit/shared-models';
import { firstValueFrom } from 'rxjs';
import { AreaStore, type SelectedArea } from './area-store';
import { DeviceLocation } from './device-location';

export type AreaPickerView = 'loading' | 'error' | 'no-cities' | 'choose-city' | 'choose-locality';

/** Why "Use my location" didn't pick an area. Each gets its own message; the list is always the fallback. */
export type LocateOutcome = 'denied' | 'off' | 'unavailable' | 'not-covered' | 'network';

/**
 * State and logic of the area picker: choose a city, then a locality from the
 * list or by device location. Provided by the picker page.
 */
@Injectable()
export class AreaPickerModel {
  private readonly geo = inject(GeoApi);
  private readonly device = inject(DeviceLocation);
  private readonly store = inject(AreaStore);

  readonly cities = rxResource({ stream: () => this.geo.cities() });

  /**
   * The area the picker starts from and ticks: by default the browsing area;
   * the page sets another when choosing something else, such as a home area.
   */
  readonly current = signal<SelectedArea | null | undefined>(undefined);
  private readonly reference = computed(() => {
    const current = this.current();
    return current === undefined ? this.store.area() : current;
  });

  /** undefined: not chosen yet (use the default); null: the person asked to change city. */
  private readonly chosenCitySlug = signal<string | null | undefined>(undefined);

  private readonly cityList = computed<CityDto[]>(() =>
    this.cities.hasValue() ? this.cities.value() : [],
  );

  /** The chosen city; by default the current area's city, or the only open city. */
  readonly city = computed<CityDto | null>(() => {
    const cities = this.cityList();
    const chosen = this.chosenCitySlug();
    const slug =
      chosen !== undefined
        ? chosen
        : (this.reference()?.city.slug ?? (cities.length === 1 ? cities[0].slug : null));
    return cities.find((c) => c.slug === slug) ?? null;
  });

  readonly canChangeCity = computed(() => this.cityList().length > 1);

  readonly localities = rxResource({
    params: () => this.city()?.slug,
    stream: ({ params: citySlug }) => this.geo.localities(citySlug),
  });

  readonly query = signal('');

  readonly matchingLocalities = computed<LocalityDto[]>(() => {
    if (!this.localities.hasValue()) return [];
    const query = normalise(this.query());
    const all = this.localities.value();
    return query ? all.filter((l) => normalise(l.name).includes(query)) : all;
  });

  readonly view = computed<AreaPickerView>(() => {
    if (this.cities.error()) return 'error';
    if (!this.cities.hasValue()) return 'loading';
    if (this.cityList().length === 0) return 'no-cities';
    return this.city() ? 'choose-locality' : 'choose-city';
  });

  readonly selectedLocalityId = computed(() => this.reference()?.locality.id ?? null);

  readonly locating = signal(false);
  readonly locateOutcome = signal<LocateOutcome | null>(null);

  chooseCity(city: CityDto): void {
    this.chosenCitySlug.set(city.slug);
    this.query.set('');
    this.locateOutcome.set(null);
  }

  changeCity(): void {
    this.chosenCitySlug.set(null);
    this.locateOutcome.set(null);
  }

  /** The area for a locality, or null if its city isn't open. */
  areaFor(locality: LocalityDto): SelectedArea | null {
    const city = this.cityList().find((c) => c.slug === locality.citySlug);
    return city ? { city, locality } : null;
  }

  /** Finds the person's locality from the device location. Null, with a reason in `locateOutcome`, if it can't. */
  async locate(): Promise<SelectedArea | null> {
    this.locating.set(true);
    this.locateOutcome.set(null);
    try {
      const position = await this.device.locate();
      if (position.kind !== 'found') {
        this.locateOutcome.set(position.kind);
        return null;
      }
      const locality = await firstValueFrom(this.geo.resolveLocality(position.point));
      const area = this.areaFor(locality);
      if (!area) this.locateOutcome.set('not-covered');
      return area;
    } catch (error) {
      const kind = apiErrorKind(error);
      this.locateOutcome.set(
        kind === 'not-found' ? 'not-covered' : kind === 'network' ? 'network' : 'unavailable',
      );
      return null;
    } finally {
      this.locating.set(false);
    }
  }
}

/** Case- and accent-insensitive matching, so "viman" finds "Viman Nagar". */
function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}
