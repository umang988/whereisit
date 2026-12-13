import { computed, inject, Injectable, signal } from '@angular/core';
import type { CityDto, LocalityDto } from '@whereisit/shared-models';
import { KEY_VALUE_STORAGE } from './key-value-storage';

/** The city and locality the person picked. Everything in the app starts from here. */
export interface SelectedArea {
  city: CityDto;
  locality: LocalityDto;
}

export const AREA_STORAGE_KEY = 'wi.area.v1';

/**
 * The person's area, kept on the device so browsing needs no account.
 * Stores only the public locality they picked, never their coordinates.
 */
@Injectable({ providedIn: 'root' })
export class AreaStore {
  private readonly storage = inject(KEY_VALUE_STORAGE);
  private readonly selected = signal<SelectedArea | null>(null);
  private readonly restored = this.restore();

  readonly area = this.selected.asReadonly();
  readonly hasArea = computed(() => this.selected() !== null);

  /** Resolves once the saved area has been read from the device. */
  ready(): Promise<void> {
    return this.restored;
  }

  async select(area: SelectedArea): Promise<void> {
    this.selected.set(area);
    await this.storage.set(AREA_STORAGE_KEY, JSON.stringify(area));
  }

  private async restore(): Promise<void> {
    try {
      const saved = await this.storage.get(AREA_STORAGE_KEY);
      const area: unknown = saved ? JSON.parse(saved) : null;
      // A newer choice made while reading wins over the saved one.
      if (isSelectedArea(area) && this.selected() === null) this.selected.set(area);
    } catch {
      // Unreadable or corrupt: the person picks their area again.
    }
  }
}

function isSelectedArea(value: unknown): value is SelectedArea {
  if (typeof value !== 'object' || value === null) return false;
  const { city, locality } = value as Partial<Record<keyof SelectedArea, unknown>>;
  return (
    hasStrings(city, ['id', 'slug', 'name']) &&
    hasStrings(locality, ['id', 'slug', 'name', 'citySlug']) &&
    (locality as LocalityDto).citySlug === (city as CityDto).slug
  );
}

function hasStrings(value: unknown, keys: string[]): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    keys.every((key) => typeof (value as Record<string, unknown>)[key] === 'string')
  );
}
