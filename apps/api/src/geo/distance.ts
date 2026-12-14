import type { DistanceBand, LatLng } from '@whereisit/shared-models';

const EARTH_RADIUS_METERS = 6_371_008.8;

/** Great-circle distance in metres. Plenty for distances within a city. */
export function metersBetween(a: LatLng, b: LatLng): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * How far someone lives from an area, as a band (REP-02). Measured between
 * area centres, so it says which areas, never where in them.
 */
export function distanceBand(meters: number, sameArea: boolean): DistanceBand {
  if (sameArea) return 'same_area';
  if (meters < 2_000) return 'under_2km';
  if (meters < 5_000) return 'under_5km';
  if (meters < 10_000) return 'under_10km';
  return 'farther';
}

/** Rounded to `step` metres, for showing a distance between public points. */
export function roundMeters(meters: number, step: number): number {
  return Math.round(meters / step) * step;
}
