import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';
import { users } from './users';

// Owned by the auth module.

export const signInProvider = pgEnum('sign_in_provider', ['google', 'apple', 'email']);

/** One way a person signs in. A user can have several (AUTH-07 links them by verified email). */
export const userIdentities = pgTable(
  'user_identities',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: signInProvider('provider').notNull(),
    /** Google's or Apple's `sub`; for email codes, the normalised address. */
    providerSubject: text('provider_subject').notNull(),
    /** The address the provider reported at the last sign-in, verified or not. */
    email: text('email'),
    ...timestamps,
  },
  (t) => [
    unique('user_identities_provider_subject_unique').on(t.provider, t.providerSubject),
    index('user_identities_user_id_idx').on(t.userId),
  ],
);

export const sessionRevokeReason = pgEnum('session_revoke_reason', [
  'sign_out',
  'sign_out_everywhere',
  'token_reuse',
  'account_suspended',
]);

/**
 * One row per refresh token. A family is one sign-in on one device: every
 * refresh marks the presented token rotated and adds the next token to the
 * family. Presenting a rotated token again revokes the whole family.
 */
export const authSessions = pgTable(
  'auth_sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    /** SHA-256 of the token; the token itself is never stored. */
    refreshTokenHash: text('refresh_token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** When this token was exchanged for the next one. Each token is good for one exchange. */
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: sessionRevokeReason('revoked_reason'),
    ...timestamps,
  },
  (t) => [
    index('auth_sessions_family_id_idx').on(t.familyId),
    index('auth_sessions_user_id_idx').on(t.userId),
  ],
);

export const otpPurpose = pgEnum('otp_purpose', ['sign_in', 'verify_phone']);
export const otpChannel = pgEnum('otp_channel', ['email', 'whatsapp']);

/** A one-time code sent by email (sign-in) or WhatsApp (phone check, AUTH-08). */
export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: id(),
    purpose: otpPurpose('purpose').notNull(),
    channel: otpChannel('channel').notNull(),
    /** Keyed hash of the address or number; the destination itself is not stored. */
    destinationHash: text('destination_hash').notNull(),
    /** The signed-in account a phone code was sent for. Null for sign-in codes. */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    /** Keyed hash of the challenge id and the code. */
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('otp_challenges_destination_idx').on(t.destinationHash, t.purpose, t.createdAt),
    index('otp_challenges_user_idx').on(t.userId, t.purpose, t.createdAt),
  ],
);
