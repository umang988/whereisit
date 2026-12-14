import { Capacitor } from '@capacitor/core';
import type { LatLng } from '@whereisit/shared-models';

/**
 * A link that opens the phone's own maps app with directions: the Android
 * chooser through `geo:`, Apple Maps on iOS, Google Maps on the web.
 */
export function directionsUrl(
  point: LatLng,
  name: string,
  platform: string = Capacitor.getPlatform(),
): string {
  const at = `${point.lat},${point.lng}`;
  if (platform === 'android') return `geo:0,0?q=${at}(${encodeURIComponent(name)})`;
  if (platform === 'ios') return `https://maps.apple.com/?daddr=${at}&q=${encodeURIComponent(name)}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${at}`;
}

/** Links open outside the app on the web; on a phone the system hands them to the maps app. */
export function externalLinkTarget(): '_blank' | null {
  return Capacitor.isNativePlatform() ? null : '_blank';
}
