import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import type { LatLng } from '@whereisit/shared-models';

export type DevicePosition =
  | { kind: 'found'; point: LatLng }
  /** The person said no, now or earlier. A normal state: offer the list. */
  | { kind: 'denied' }
  /** Location services are switched off on the device. */
  | { kind: 'off' }
  /** No fix in time, or any other failure. */
  | { kind: 'unavailable' };

/** Browser `GeolocationPositionError.PERMISSION_DENIED`, and the plugin's codes on Android and iOS. */
const DENIED_CODES = new Set<unknown>([1, 'OS-PLUG-GLOC-0003']);
const OFF_CODES = new Set<unknown>(['OS-PLUG-GLOC-0007', 'OS-PLUG-GLOC-0009', 'OS-PLUG-GLOC-0017']);

export function classifyLocationError(error: unknown): DevicePosition {
  const code =
    typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  if (DENIED_CODES.has(code)) return { kind: 'denied' };
  if (OFF_CODES.has(code)) return { kind: 'off' };
  return { kind: 'unavailable' };
}

/** Coarse and possibly a few minutes old: enough to find a locality. */
const OPTIONS: PositionOptions = {
  enableHighAccuracy: false,
  timeout: 10_000,
  maximumAge: 5 * 60_000,
};

/**
 * One coarse location fix, taken only when the person taps "Use my location".
 * The app never asks for precise location.
 */
@Injectable({ providedIn: 'root' })
export class DeviceLocation {
  async locate(): Promise<DevicePosition> {
    try {
      return Capacitor.isNativePlatform()
        ? await this.locateNative()
        : await this.locateInBrowser();
    } catch (error) {
      return classifyLocationError(error);
    }
  }

  /**
   * The Geolocation plugin is loaded only on Android and iOS, where it comes from
   * the app package: its entry bundles a 250 kB location-button element the web
   * app doesn't need.
   */
  private async locateNative(): Promise<DevicePosition> {
    const { Geolocation } = await import('@capacitor/geolocation');
    const status = await Geolocation.requestPermissions({ permissions: ['coarseLocation'] });
    if (status.coarseLocation !== 'granted') return { kind: 'denied' };
    const { coords } = await Geolocation.getCurrentPosition(OPTIONS);
    return { kind: 'found', point: { lat: coords.latitude, lng: coords.longitude } };
  }

  /** The browser asks for permission here. */
  private locateInBrowser(): Promise<DevicePosition> {
    if (!('geolocation' in navigator)) return Promise.resolve({ kind: 'unavailable' });
    return new Promise((resolve) =>
      navigator.geolocation.getCurrentPosition(
        ({ coords }) =>
          resolve({ kind: 'found', point: { lat: coords.latitude, lng: coords.longitude } }),
        (error) => resolve(classifyLocationError(error)),
        OPTIONS,
      ),
    );
  }
}
