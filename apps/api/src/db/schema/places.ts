import type { PlaceHours } from '@whereisit/shared-models';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { categories } from './catalog';
import { geoPoint, id, timestamps } from './columns';
import { cities, localities } from './geo';
import { media } from './media';
import { contentFlag } from './requests';
import { users } from './users';

// Owned by the places module.

/** Same values as `PLACE_STATUSES` in shared-models. */
export const placeStatus = pgEnum('place_status', ['active', 'closed', 'merged', 'removed']);

/**
 * A shop, service or person-run business with a location (PLACE-01). Its pin
 * is public: unlike a person's position, a place's is meant to be found.
 */
export const places = pgTable(
  'places',
  {
    id: id(),
    /** Who added it. Never shown: places are the community's. */
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    /** Made by the app once per form, so a retried add returns the first place. */
    clientRef: uuid('client_ref').notNull(),
    cityId: uuid('city_id')
      .notNull()
      .references(() => cities.id),
    /** The locality the pin is in, worked out by the API. */
    localityId: uuid('locality_id')
      .notNull()
      .references(() => localities.id),
    location: geoPoint('location').notNull(),
    name: text('name').notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id),
    addressText: text('address_text'),
    /**
     * The E.164 number, encrypted with FieldCipher. Public on the place page,
     * but many places are one person's business, so it isn't kept in clear.
     */
    phoneEnc: text('phone_enc'),
    hours: jsonb('hours').$type<PlaceHours>(),
    photoId: uuid('photo_id')
      .unique()
      .references(() => media.id),
    status: placeStatus('status').notNull().default('active'),
    /** Set with status `merged`: the place this duplicate was folded into. */
    mergedIntoId: uuid('merged_into_id').references((): AnyPgColumn => places.id),
    /** Kept by the outcome loop (S08); never by paid features. */
    confirmationsCount: integer('confirmations_count').notNull().default(0),
    lastConfirmedAt: timestamp('last_confirmed_at', { withTimezone: true }),
    /** When the details were last added, checked or confirmed: "last checked" on the place page. */
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
    /** Links and emails in the name or address, for moderators. Phone numbers belong here, so they aren't flagged. */
    flags: contentFlag('flags')
      .array()
      .notNull()
      .default(sql`'{}'::content_flag[]`),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('places_creator_client_ref_uq').on(t.createdBy, t.clientRef),
    // Newest first in a locality: ids are UUID v7, so they sort by time.
    index('places_locality_id_idx').on(t.localityId, t.id),
    // Places added in the last day (rate limit).
    index('places_creator_created_idx').on(t.createdBy, t.createdAt),
    // Distances in metres ("within 100 m") go through geography, so the index does too.
    index('places_location_geog_gix').using('gist', sql`(${t.location}::geography)`),
  ],
);

export type Place = typeof places.$inferSelect;
