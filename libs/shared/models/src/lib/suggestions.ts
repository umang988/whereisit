import { z } from 'zod';
import type { ApiErrorDto } from './errors';
import type { PlaceSummaryDto } from './places';
import { paragraphs } from './text';
import type { PersonDto } from './users';

/**
 * How the suggester knows (ANS-02): they go regularly, went once, or heard
 * about it from someone. Required, and shown on the suggestion.
 */
export const KNOWLEDGE_SOURCES = ['regular', 'once', 'heard'] as const;
export type KnowledgeSource = (typeof KNOWLEDGE_SOURCES)[number];

/**
 * The suggester's connection to the place (ANS-03), disclosed when they
 * suggest it and shown as a label before what they wrote.
 */
export const AFFILIATIONS = ['none', 'owner_or_staff', 'family_or_friend'] as const;
export type Affiliation = (typeof AFFILIATIONS)[number];

export const SUGGESTION_BODY_MIN = 10;
export const SUGGESTION_BODY_MAX = 1000;

/** One person can suggest up to this many places (or pieces of advice) on one request. */
export const SUGGESTIONS_PER_REQUEST = 3;

/** Why they recommend it, or their advice. Paragraphs kept. */
export const suggestionBodySchema = z
  .string()
  .max(SUGGESTION_BODY_MAX * 2)
  .transform(paragraphs)
  .pipe(
    z
      .string()
      .min(SUGGESTION_BODY_MIN, `Use at least ${SUGGESTION_BODY_MIN} characters`)
      .max(SUGGESTION_BODY_MAX, `Use ${SUGGESTION_BODY_MAX} characters or fewer`),
  );

/**
 * Suggests a place, or gives advice, on a request (ANS-01). A place is
 * suggested once per request: suggesting one already there fails with
 * `already_suggested`. Needs a verified phone.
 */
export const createSuggestionSchema = z.object({
  /** Made by the app once per draft, so a retry returns the suggestion already posted. */
  clientRef: z.uuid(),
  body: suggestionBodySchema,
  /** An active place, or null for advice without one. */
  placeId: z.uuid().nullable().default(null),
  knowledgeSource: z.enum(KNOWLEDGE_SOURCES),
  /** Asked, never assumed: "none" is the suggester saying so. */
  affiliation: z.enum(AFFILIATIONS),
});
export type CreateSuggestionRequest = z.input<typeof createSuggestionSchema>;

/**
 * Roughly how far the suggester lives from the request's area (REP-02),
 * measured between the two areas' centres. Never a number: where someone
 * lives is theirs to keep.
 */
export const DISTANCE_BANDS = ['same_area', 'under_2km', 'under_5km', 'under_10km', 'farther'] as const;
export type DistanceBand = (typeof DISTANCE_BANDS)[number];

/** The place a suggestion recommends, with what the card needs to call or find it. */
export interface SuggestedPlaceDto extends PlaceSummaryDto {
  /** E.164, shared publicly by the place. */
  phone: string | null;
  /** From the centre of the request's area, rounded to 50 m. */
  distanceMeters: number;
}

/** Why to trust a suggestion (REP-02), shown under it with the person's time in the city. */
export interface TrustLineDto {
  /** Null when the suggester hasn't said where they live. */
  distance: DistanceBand | null;
  /** Their suggestions that worked for the asker, in any request. */
  confirmedSuggestions: number;
}

/**
 * A suggestion as anyone sees it. Lists come ranked by PRD §9 (outcomes,
 * acceptance, confirmations, weighted votes); paid content never enters the ranking.
 */
export interface SuggestionDto {
  id: string;
  requestId: string;
  body: string;
  /** Null for advice without a place. */
  place: SuggestedPlaceDto | null;
  knowledgeSource: KnowledgeSource;
  affiliation: Affiliation;
  author: PersonDto;
  trust: TrustLineDto;
  /** People who marked it helpful. Ranking weighs their votes; this counts them. */
  helpfulCount: number;
  /** The signed-in viewer marked it helpful. False without an account. */
  helpfulByViewer: boolean;
  createdAt: string;
}

/** The suggestion's helpful count after marking or unmarking it. */
export interface SuggestionVoteDto {
  helpfulCount: number;
  helpfulByViewer: boolean;
}

/** What a local said about a place in a suggestion: "What locals say" on the place page (PLACE-02). */
export interface PlaceQuoteDto {
  id: string;
  requestId: string;
  body: string;
  knowledgeSource: KnowledgeSource;
  affiliation: Affiliation;
  author: PersonDto;
  createdAt: string;
}

/**
 * - `content_not_allowed` (400): profanity in `body`.
 * - `contact_details_not_allowed` (400): a phone number, link or email in
 *   `body`. They belong in the place's details.
 * - `place_unavailable` (400): the place is closed, merged or removed.
 * - `name_required` (400): the suggester has no name yet.
 * - `own_request` (403): people can't suggest on their own request.
 * - `already_suggested` (409): this place is already suggested on this
 *   request; `suggestionId` names it. Mark it helpful instead.
 * - `too_many_on_request` (409): SUGGESTIONS_PER_REQUEST already.
 * - `request_closed` (409): the request no longer takes suggestions.
 * - `own_suggestion` (403): people can't mark their own suggestion helpful.
 */
export type SuggestionErrorCode =
  | 'content_not_allowed'
  | 'contact_details_not_allowed'
  | 'place_unavailable'
  | 'name_required'
  | 'own_request'
  | 'already_suggested'
  | 'too_many_on_request'
  | 'request_closed'
  | 'own_suggestion';

export interface AlreadySuggestedErrorDto extends ApiErrorDto {
  statusCode: 409;
  code: 'already_suggested';
  suggestionId: string;
}
