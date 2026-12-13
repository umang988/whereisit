import type { CityDto, LocalityDto } from '@whereisit/shared-models';
import type { SelectedArea } from '../area/area-store';
import type { KeyValueStorage } from '../area/key-value-storage';

/** Test data and fakes shared by the app's specs. */

export const pune: CityDto = {
  id: '0193a000-0000-7000-8000-000000000001',
  slug: 'pune',
  name: 'Pune',
  state: 'Maharashtra',
  centroid: { lat: 18.5204, lng: 73.8567 },
};

export const mumbai: CityDto = {
  id: '0193a000-0000-7000-8000-000000000002',
  slug: 'mumbai',
  name: 'Mumbai',
  state: 'Maharashtra',
  centroid: { lat: 19.076, lng: 72.8777 },
};

export const baner: LocalityDto = {
  id: '0193a000-0000-7000-8000-000000000011',
  slug: 'baner',
  name: 'Baner',
  citySlug: 'pune',
  centroid: { lat: 18.559, lng: 73.7868 },
};

export const vimanNagar: LocalityDto = {
  id: '0193a000-0000-7000-8000-000000000012',
  slug: 'viman-nagar',
  name: 'Viman Nagar',
  citySlug: 'pune',
  centroid: { lat: 18.5679, lng: 73.9143 },
};

export const bandra: LocalityDto = {
  id: '0193a000-0000-7000-8000-000000000021',
  slug: 'bandra',
  name: 'Bandra',
  citySlug: 'mumbai',
  centroid: { lat: 19.0596, lng: 72.8295 },
};

export const banerArea: SelectedArea = { city: pune, locality: baner };

/** In-memory stand-in for Capacitor Preferences. */
export class MemoryStorage implements KeyValueStorage {
  readonly values = new Map<string, string>();

  constructor(initial: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(initial)) this.values.set(key, value);
  }

  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.values.delete(key);
  }
}
