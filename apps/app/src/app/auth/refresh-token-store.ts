import { InjectionToken } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';

/**
 * Where the Android and iOS apps keep the refresh token: the Android Keystore
 * (encrypted preferences, excluded from backups) or the iOS Keychain. The web
 * has none: there the API keeps the token in an httpOnly cookie the app never
 * sees, because the plugin's web fallback is plain localStorage.
 */
export interface RefreshTokenStore {
  read(): Promise<string | null>;
  write(token: string): Promise<void>;
  clear(): Promise<void>;
}

const KEY = 'wi.refreshToken';

const secureStorage: RefreshTokenStore = {
  // The plugin rejects when the key doesn't exist.
  read: () => SecureStoragePlugin.get({ key: KEY }).then(
    ({ value }) => value || null,
    () => null,
  ),
  write: async (token) => {
    await SecureStoragePlugin.set({ key: KEY, value: token });
  },
  clear: () => SecureStoragePlugin.remove({ key: KEY }).then(
    () => undefined,
    () => undefined,
  ),
};

/** Secure storage on Android and iOS; null on the web. */
export const REFRESH_TOKEN_STORE = new InjectionToken<RefreshTokenStore | null>(
  'REFRESH_TOKEN_STORE',
  { providedIn: 'root', factory: () => (Capacitor.isNativePlatform() ? secureStorage : null) },
);
