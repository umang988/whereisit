import { sql } from 'drizzle-orm';
import {
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';
import { places } from './places';
import { requests } from './requests';
import { users } from './users';

// Owned by the suggestions module.

/** Same values as `KNOWLEDGE_SOURCES` in shared-models. */
export const knowledgeSource = pgEnum('knowledge_source', ['regular', 'once', 'heard']);

/** Same values as `AFFILIATIONS` in shared-models. */
export const affiliation = pgEnum('affiliation', ['none', 'owner_or_staff', 'family_or_friend']);

/** `removed`: taken down by a moderator (S09); gone for everyone and out of every count. */
export const suggestionStatus = pgEnum('suggestion_status', ['visible', 'removed']);

/** A local's recommendation in reply to a request (ANS-01..03). */
export const suggestions = pgTable(
  'suggestions',
  {
    id: id(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => requests.id),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id),
    /** Made by the app once per draft, so a retried post returns the first one. */
    clientRef: uuid('client_ref').notNull(),
    body: text('body').notNull(),
    /** Null for advice without a place. */
    placeId: uuid('place_id').references(() => places.id),
    knowledgeSource: knowledgeSource('knowledge_source').notNull(),
    affiliation: affiliation('affiliation').notNull(),
    status: suggestionStatus('status').notNull().default('visible'),
    /** PRD §9, kept up to date as its inputs change. Paid features never touch it. */
    score: doublePrecision('score').notNull().default(0),
    /** Votes of every weight: what people see. The score weighs them. */
    helpfulCount: integer('helpful_count').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('suggestions_author_client_ref_uq').on(t.authorId, t.clientRef),
    // ANS-01: a place is suggested once per request. A removed suggestion frees it.
    uniqueIndex('suggestions_request_place_uq')
      .on(t.requestId, t.placeId)
      .where(sql`${t.placeId} is not null and ${t.status} = 'visible'`),
    // A request's suggestions, best first.
    index('suggestions_request_rank_idx').on(t.requestId, t.score.desc(), t.id.desc()),
    // Suggestions in the last hour (rate limit), and later "my suggestions".
    index('suggestions_author_created_idx').on(t.authorId, t.createdAt),
    // "What locals say" on the place page.
    index('suggestions_place_idx').on(t.placeId),
  ],
);

export type Suggestion = typeof suggestions.$inferSelect;

/** "Helpful" on a suggestion (ANS-04), one per person, with its weight when cast (PRD §9). */
export const suggestionVotes = pgTable(
  'suggestion_votes',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    suggestionId: uuid('suggestion_id')
      .notNull()
      .references(() => suggestions.id),
    /** 0 to 3. 0 from an account under 7 days old; counted, but moves nothing. */
    weight: doublePrecision('weight').notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.suggestionId] }),
    index('suggestion_votes_suggestion_idx').on(t.suggestionId),
  ],
);
