import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  date,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';
import { cities, localities } from './geo';
import { media } from './media';

/** Same values as `USER_ROLES` in shared-models (a test checks they match). */
export const userRole = pgEnum('user_role', ['user', 'vendor_owner', 'moderator', 'admin']);
export const userStatus = pgEnum('user_status', ['active', 'suspended']);

/** Owned by the users module. */
export const users = pgTable('users', {
  id: id(),
  /**
   * Verified email, lower case, or null. Unique: an account signing in with
   * Google, Apple or an email code that carries the same verified address is
   * linked to this one (AUTH-07).
   */
  email: text('email').unique(),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  displayName: text('display_name'),
  roles: userRole('roles')
    .array()
    .notNull()
    .default(sql`'{user}'::user_role[]`),
  status: userStatus('status').notNull().default('active'),

  // Profile (AUTH-03). The city is the home locality's, kept here for per-city reputation.
  homeCityId: uuid('home_city_id').references(() => cities.id),
  homeLocalityId: uuid('home_locality_id').references(() => localities.id),
  /** The first day of the month they moved to their home city. */
  inCitySince: date('in_city_since'),
  /** Born and raised in their home city. */
  bornHere: boolean('born_here').notNull().default(false),
  /** The profile photo: a ready image with purpose `avatar`. */
  photoMediaId: uuid('photo_media_id').references((): AnyPgColumn => media.id),

  // Phone check (AUTH-08). One account per phone: the hash is unique.
  /** The E.164 number, encrypted with FieldCipher. Read only to show its owner a masked copy. */
  phoneEnc: text('phone_enc'),
  /** Keyed hash of the E.164 number, for the one-account-per-phone rule. */
  phoneHash: text('phone_hash').unique(),
  phoneVerifiedAt: timestamp('phone_verified_at', { withTimezone: true }),

  // Terms and community guidelines (MOD-05), accepted by continuing at sign-in.
  termsVersion: text('terms_version'),
  termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true }),
  ...timestamps,
});

export type User = typeof users.$inferSelect;
