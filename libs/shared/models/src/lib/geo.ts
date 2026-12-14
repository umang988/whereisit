import { z } from 'zod';

/** A WGS84 coordinate. Latitude first, as people say it. */
export interface LatLng {
  lat: number;
  lng: number;
}

export interface CityDto {
  id: string;
  slug: string;
  name: string;
  state: string;
  centroid: LatLng;
}

/**
 * A neighbourhood people pick as "where I am". Its centroid is public
 * area data; exact user coordinates are never sent to clients.
 */
export interface LocalityDto {
  id: string;
  slug: string;
  name: string;
  citySlug: string;
  centroid: LatLng;
}

/** A locality with its city: someone's home area, for example. */
export interface AreaDto {
  city: CityDto;
  locality: LocalityDto;
}

export const latLngQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export type LatLngQuery = z.infer<typeof latLngQuerySchema>;

export const slugSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Must be lowercase words joined by hyphens');

/** Finds a spot on the map from words: an area, a road or a landmark in one city. */
export const geoSearchQuerySchema = z.object({
  q: z.string().trim().min(2, 'Type at least 2 characters').max(120),
  citySlug: slugSchema,
});
export interface GeoSearchQuery {
  q: string;
  citySlug: string;
}

/** A spot the search found. The map moves there; the person puts the pin on the exact place. */
export interface GeoSearchResultDto {
  label: string;
  /** More about where it is, such as the city. */
  detail: string | null;
  point: LatLng;
}
