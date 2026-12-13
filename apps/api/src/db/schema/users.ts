import { sql } from 'drizzle-orm';
import { pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';

/** Same values as `USER_ROLES` in shared-models (a test checks they match). */
export const userRole = pgEnum('user_role', ['user', 'vendor_owner', 'moderator', 'admin']);
export const userStatus = pgEnum('user_status', ['active', 'suspended']);

/** Owned by the users module. Profile and phone columns arrive with AUTH-03 and AUTH-08. */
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
  ...timestamps,
});

export type User = typeof users.$inferSelect;
