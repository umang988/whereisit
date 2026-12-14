import { z } from 'zod';
import type { CategoryRefDto } from './catalog';
import type { ApiErrorDto } from './errors';
import type { AreaDto, LatLng } from './geo';
import type { MediaDto } from './media';
import { oneLine } from './text';

/**
 * `closed`: reported closed for good. `merged`: a duplicate, folded into
 * `mergedIntoId`. `removed`: taken down by a moderator; gone for everyone.
 */
export const PLACE_STATUSES = ['active', 'closed', 'merged', 'removed'] as const;
export type PlaceStatus = (typeof PLACE_STATUSES)[number];

export const PLACE_NAME_MIN = 2;
export const PLACE_NAME_MAX = 80;
export const PLACE_ADDRESS_MAX = 200;

/**
 * Another place with a similar name this close is offered as the same place
 * before a new one is added (PLACE-03).
 */
export const DUPLICATE_RADIUS_METERS = 100;

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const placeNameSchema = z
  .string()
  .max(PLACE_NAME_MAX * 4)
  .transform(oneLine)
  .pipe(
    z
      .string()
      .min(PLACE_NAME_MIN, `Use at least ${PLACE_NAME_MIN} characters`)
      .max(PLACE_NAME_MAX, `Use ${PLACE_NAME_MAX} characters or fewer`),
  );

/** Directions in words, such as "Shop 4, opposite the bus stop". Empty means none. */
export const placeAddressSchema = z
  .string()
  .max(PLACE_ADDRESS_MAX * 2)
  .transform(oneLine)
  .pipe(z.string().max(PLACE_ADDRESS_MAX, `Use ${PLACE_ADDRESS_MAX} characters or fewer`))
  .transform((value) => value || null)
  .nullable()
  .default(null);

/**
 * An Indian phone number a place shares publicly: a mobile, or a landline
 * with its area code ("020 2567 8901"). Read as E.164, `+91` and 10 digits.
 */
export const placePhoneSchema = z
  .string()
  .max(24)
  .transform((value) => value.replace(/[\s\-().]/g, ''))
  .transform((value) => value.replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, ''))
  .pipe(
    z
      .string()
      .regex(/^[2-9]\d{9}$/, 'Enter a 10-digit number, with the area code for a landline'),
  )
  .transform((digits) => `+91${digits}`);

/** A time of day on the 24-hour clock, `HH:MM`. */
export const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time like 09:30');

/**
 * When a place is open: the same hours every day it opens. A closing time
 * earlier than the opening time means it closes after midnight.
 */
export const placeHoursSchema = z
  .object({
    opens: timeOfDaySchema,
    closes: timeOfDaySchema,
    closedDays: z
      .array(z.enum(WEEKDAYS))
      .max(WEEKDAYS.length)
      .default([])
      // Once each, in week order.
      .transform((days) => WEEKDAYS.filter((day) => days.includes(day))),
  })
  .refine((hours) => hours.opens !== hours.closes, {
    path: ['closes'],
    message: 'Opening and closing times are the same',
  })
  .refine((hours) => hours.closedDays.length < WEEKDAYS.length, {
    path: ['closedDays'],
    message: 'A place has to open on at least one day',
  });
export type PlaceHours = z.output<typeof placeHoursSchema>;

/** A point on the map. A place's pin is public, unlike a person's position. */
export const pointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** Adds a place that isn't listed yet (PLACE-01). */
export const createPlaceSchema = z.object({
  /** Made by the app once per form, so a retry returns the place already added. */
  clientRef: z.uuid(),
  name: placeNameSchema,
  categoryId: z.uuid(),
  /** Where the pin is. The API works out the locality from it. */
  location: pointSchema,
  addressText: placeAddressSchema,
  phone: placePhoneSchema.nullable().default(null),
  hours: placeHoursSchema.nullable().default(null),
  /** An uploaded, completed image (purpose `place_photo`). */
  photoId: z.uuid().nullable().default(null),
  /**
   * Places the API offered as possible duplicates that the person said are
   * different (PLACE-03). Any other similar place nearby is offered again.
   */
  notDuplicateOf: z.array(z.uuid()).max(20).default([]),
});
export type CreatePlaceRequest = z.input<typeof createPlaceSchema>;

/** Places near a pin with a name like this one, to offer before adding a duplicate (PLACE-03). */
export const similarPlacesQuerySchema = z.object({
  name: placeNameSchema,
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});
export interface SimilarPlacesQuery {
  name: string;
  lat: number;
  lng: number;
}

/** How far from the point place search looks. A suggestion is about somewhere nearby. */
export const PLACE_SEARCH_RADIUS_METERS = 10_000;

/**
 * Places near a point, to pick one for a suggestion: by name with `q`
 * ("laxmi" finds Lakshmi Tailors), or the nearest in a category with only
 * `categoryId`. At least one of the two.
 */
export const searchPlacesQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    q: z
      .string()
      .max(PLACE_NAME_MAX * 2)
      .transform(oneLine)
      .pipe(z.string().max(PLACE_NAME_MAX))
      .optional()
      .transform((value) => value || undefined),
    categoryId: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(20).default(8),
  })
  .refine((query) => query.q !== undefined || query.categoryId !== undefined, {
    path: ['q'],
    message: 'Type a name, or choose a category',
  });
export interface SearchPlacesQuery {
  lat: number;
  lng: number;
  q?: string;
  categoryId?: string;
  /** 1 to 20; 8 when left out. */
  limit?: number;
}

/** Places in one locality, newest first. Pass `nextCursor` back as `cursor` for more. */
export const listPlacesQuerySchema = z.object({
  localityId: z.uuid(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export interface ListPlacesQuery {
  localityId: string;
  cursor?: string;
  /** 1 to 50; 20 when left out. */
  limit?: number;
}

/** A place in a list. */
export interface PlaceSummaryDto {
  id: string;
  name: string;
  category: CategoryRefDto;
  /** The locality the pin is in. */
  localityName: string;
  location: LatLng;
  photo: MediaDto | null;
  status: PlaceStatus;
  confirmationsCount: number;
}

/** A place near the pin with a similar name: probably the same one. */
export interface SimilarPlaceDto extends PlaceSummaryDto {
  /** From the pin, rounded to 5 m. */
  distanceMeters: number;
}

/** A place that place search found near a point. */
export interface NearbyPlaceDto extends PlaceSummaryDto {
  /** From the point searched around, rounded to 50 m. */
  distanceMeters: number;
}

/**
 * A place as anyone sees it (PLACE-02). Who added it isn't shown: places are
 * the community's, and where someone goes is their own business.
 */
export interface PlaceDto {
  id: string;
  name: string;
  category: CategoryRefDto;
  area: AreaDto;
  location: LatLng;
  addressText: string | null;
  /** E.164 (`+91…`). Only numbers the place shares publicly are added. */
  phone: string | null;
  hours: PlaceHours | null;
  photo: MediaDto | null;
  status: PlaceStatus;
  /** Set when `status` is `merged`: open this place instead. */
  mergedIntoId: string | null;
  confirmationsCount: number;
  lastConfirmedAt: string | null;
  /** When someone last added, checked or confirmed the details. */
  checkedAt: string;
  createdAt: string;
}

export interface PlacePageDto {
  items: PlaceSummaryDto[];
  /** Null on the last page. */
  nextCursor: string | null;
}

/**
 * - `possible_duplicate` (409): similar places are near the pin; `candidates`
 *   lists them. Use one, or send their ids in `notDuplicateOf`.
 * - `outside_area` (400): the pin isn't in an area we cover yet.
 * - `content_not_allowed` (400): profanity; `issues` says which field.
 */
export type PlaceErrorCode = 'possible_duplicate' | 'outside_area' | 'content_not_allowed';

export interface PossibleDuplicateErrorDto extends ApiErrorDto {
  statusCode: 409;
  code: 'possible_duplicate';
  candidates: SimilarPlaceDto[];
}
