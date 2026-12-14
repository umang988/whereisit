import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';
import { users } from './users';

// Owned by the media module.

/** Same values as `MEDIA_PURPOSES` in shared-models. */
export const mediaPurpose = pgEnum('media_purpose', ['request_photo', 'avatar', 'place_photo']);

/**
 * `pending`: waiting for the upload. `ready`: re-encoded without metadata and
 * public. `rejected`: the upload wasn't a usable image. `deleted`: replaced or
 * removed; its public file is gone.
 */
export const mediaStatus = pgEnum('media_status', ['pending', 'ready', 'rejected', 'deleted']);

/** One uploaded image. Only `ready` images are ever shown, and each is used once. */
export const media = pgTable(
  'media',
  {
    id: id(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id),
    purpose: mediaPurpose('purpose').notNull(),
    status: mediaStatus('status').notNull().default('pending'),
    /** What the app said it would upload. The file itself is checked when it is processed. */
    declaredType: text('declared_type').notNull(),
    declaredBytes: integer('declared_bytes').notNull(),
    /** The processed, public file. Set once ready. */
    objectKey: text('object_key'),
    width: integer('width'),
    height: integer('height'),
    byteSize: integer('byte_size'),
    /** When a request or profile took the image. */
    attachedAt: timestamp('attached_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('media_owner_created_idx').on(t.ownerId, t.createdAt)],
);

export type Media = typeof media.$inferSelect;
