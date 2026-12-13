import { InjectionToken } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

/** Small, non-secret settings kept on the device. Tokens go to secure storage instead (S04). */
export interface KeyValueStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Capacitor Preferences: native key-value storage on Android and iOS, localStorage on the web. */
const preferences: KeyValueStorage = {
  get: async (key) => (await Preferences.get({ key })).value,
  set: (key, value) => Preferences.set({ key, value }),
  remove: (key) => Preferences.remove({ key }),
};

export const KEY_VALUE_STORAGE = new InjectionToken<KeyValueStorage>('KEY_VALUE_STORAGE', {
  providedIn: 'root',
  factory: () => preferences,
});
