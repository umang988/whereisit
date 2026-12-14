import { sql } from 'drizzle-orm';
import { index, integer, pgEnum, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { categories } from './catalog';
import { geoPoint, id, timestamps } from './columns';
import { cities, localities } from './geo';
import { media } from './media';
import { users } from './users';

// Owned by the requests module.

/** Same values as `URGENCIES` in shared-models. */
export const requestUrgency = pgEnum('request_urgency', ['today', 'this_week', 'whenever']);

/** Same values as `REQUEST_STATUSES` in shared-models. */
export const requestStatus = pgEnum('request_status', [
  'open',
  'answered',
  'resolved',
  'closed',
  'removed',
]);

/** What the automatic checks found for moderators to review (ASK-04). */
export const contentFlag = pgEnum('content_flag', ['phone_number', 'link', 'email']);

/** Something a person needs, asked in one locality (ASK-01). */
export const requests = pgTable(
  'requests',
  {
    id: id(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id),
    /** Made by the app once per draft, so a retried post returns the first one. */
    clientRef: uuid('client_ref').notNull(),
    cityId: uuid('city_id')
      .notNull()
      .references(() => cities.id),
    localityId: uuid('locality_id')
      .notNull()
      .references(() => localities.id),
    /**
     * The locality's centre when posted, for distances and finding nearby
     * helpers. Never sent to clients. Not the asker's position: the app never
     * sends one.
     */
    location: geoPoint('location').notNull(),
    title: text('title').notNull(),
    body: text('body'),
    categoryId: uuid('category_id').references(() => categories.id),
    urgency: requestUrgency('urgency').notNull(),
    budgetInr: integer('budget_inr'),
    photoId: uuid('photo_id')
      .unique()
      .references(() => media.id),
    /** `open` moves to `answered` with the first suggestion. */
    status: requestStatus('status').notNull().default('open'),
    /** Visible suggestions, kept by the suggestions module through RequestsService. */
    suggestionsCount: integer('suggestions_count').notNull().default(0),
    /** Phone numbers, links and emails found in the text. The request is posted; moderators review it. */
    flags: contentFlag('flags')
      .array()
      .notNull()
      .default(sql`'{}'::content_flag[]`),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('requests_author_client_ref_uq').on(t.authorId, t.clientRef),
    // Newest first in a locality: ids are UUID v7, so they sort by time.
    index('requests_locality_id_idx').on(t.localityId, t.id),
    // Posts in the last hour (rate limit), and later "my requests".
    index('requests_author_created_idx').on(t.authorId, t.createdAt),
    // Distances in metres (the feed's radius) go through geography, so the index does too.
    index('requests_location_geog_gix').using('gist', sql`(${t.location}::geography)`),
  ],
);

export type Request = typeof requests.$inferSelect;
