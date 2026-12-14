import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  type AlreadySuggestedErrorDto,
  type createSuggestionSchema,
  type PlaceQuoteDto,
  type SuggestionDto,
  type SuggestionErrorCode,
  SUGGESTIONS_PER_REQUEST,
  type SuggestionVoteDto,
} from '@whereisit/shared-models';
import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { apiError, invalidFields } from '../common/api-errors';
import { TooManyRequestsException } from '../common/rate-limit';
import { DB, type Database, type Executor, isUniqueViolation } from '../db/database';
import { type Suggestion, suggestions, suggestionVotes } from '../db/schema';
import { distanceBand, metersBetween } from '../geo/distance';
import { GeoService } from '../geo/geo.service';
import { checkContent } from '../moderation/content-checks';
import { PlacesService } from '../places/places.service';
import { suggestionScore, voteWeight } from '../ranking/scores';
import {
  type RequestForSuggestions,
  RequestsService,
  TAKING_SUGGESTIONS,
} from '../requests/requests.service';
import { UsersService } from '../users/users.service';

export type NewSuggestion = z.output<typeof createSuggestionSchema>;

/** Per person, counted from the table so it survives restarts and holds across instances. */
export const SUGGESTIONS_PER_HOUR = 20;

/** A request shows at most this many; more than a phone screen can sensibly hold. */
const MAX_LISTED = 100;
/** "What locals say" on a place page. */
const MAX_QUOTES = 20;

const MESSAGES: Record<Exclude<SuggestionErrorCode, 'content_not_allowed' | 'contact_details_not_allowed' | 'place_unavailable'>, string> = {
  name_required: 'Add your name before you suggest a place.',
  own_request: "You can't suggest on your own request.",
  already_suggested: 'Someone already suggested this place here. Mark it helpful instead.',
  too_many_on_request: `You can make up to ${SUGGESTIONS_PER_REQUEST} suggestions on one request.`,
  request_closed: 'This request no longer takes suggestions.',
  own_suggestion: "You can't mark your own suggestion helpful.",
};

function suggestionError(status: number, code: keyof typeof MESSAGES, extra: Record<string, unknown> = {}) {
  return apiError(status, code, MESSAGES[code], extra);
}

function alreadySuggested(suggestionId: string) {
  const extra: Pick<AlreadySuggestedErrorDto, 'suggestionId'> = { suggestionId };
  return suggestionError(409, 'already_suggested', extra);
}

/**
 * Owns `suggestions` and `suggestion_votes`: suggesting a place or giving
 * advice (ANS-01) with how the suggester knows (ANS-02) and their connection
 * (ANS-03), marking suggestions helpful with weighted votes (ANS-04), and the
 * trust line shown with each (REP-02). Lists are ranked by PRD §9.
 */
@Injectable()
export class SuggestionsService {
  private readonly logger = new Logger('Suggestions');

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly users: UsersService,
    private readonly requests: RequestsService,
    private readonly places: PlacesService,
    private readonly geo: GeoService,
  ) {}

  /**
   * Adds a suggestion. A repeat with the same `clientRef` answers with the one
   * already posted (`created: false`).
   */
  async create(
    authorId: string,
    requestId: string,
    input: NewSuggestion,
  ): Promise<{ suggestion: SuggestionDto; created: boolean }> {
    const existing = await this.findByClientRef(authorId, input.clientRef);
    if (existing) return { suggestion: await this.one(existing, authorId), created: false };

    const author = await this.users.findById(authorId);
    if (!author?.displayName) throw suggestionError(400, 'name_required');

    const content = checkContent([{ path: 'body', value: input.body }]);
    if (content.blocked.length > 0) {
      throw invalidFields(
        [{ path: 'body', message: 'Remove the offensive words' }],
        'content_not_allowed' satisfies SuggestionErrorCode,
      );
    }
    // Architecture §7: contact details belong in a place's details, where they can be checked.
    if (content.flags.length > 0) {
      throw invalidFields(
        [{ path: 'body', message: "Put phone numbers and links in the place's details instead" }],
        'contact_details_not_allowed' satisfies SuggestionErrorCode,
      );
    }

    const request = await this.requests.findForSuggestions(requestId);
    if (!request) throw new NotFoundException('No such request.');
    if (request.authorId === authorId) throw suggestionError(403, 'own_request');
    if (!TAKING_SUGGESTIONS.includes(request.status)) throw suggestionError(409, 'request_closed');
    if (input.placeId && !(await this.places.isSuggestable(input.placeId))) {
      throw invalidFields(
        [{ path: 'placeId', message: 'This place is closed or no longer listed. Choose another.' }],
        'place_unavailable' satisfies SuggestionErrorCode,
      );
    }

    let row: Suggestion;
    try {
      row = await this.db.transaction(async (tx) => {
        await this.checkLimits(tx, authorId, requestId);
        if (input.placeId) {
          const already = await this.findForPlace(tx, requestId, input.placeId);
          if (already) throw alreadySuggested(already.id);
        }
        const [inserted] = await tx
          .insert(suggestions)
          .values({
            requestId,
            authorId,
            clientRef: input.clientRef,
            body: input.body,
            placeId: input.placeId,
            knowledgeSource: input.knowledgeSource,
            affiliation: input.affiliation,
          })
          .returning();
        await this.requests.suggestionAdded(requestId, tx);
        return inserted;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // The same post arrived twice at once, or two people suggested the same place at once.
      const winner = await this.findByClientRef(authorId, input.clientRef);
      if (winner) return { suggestion: await this.one(winner, authorId), created: false };
      const already = input.placeId && (await this.findForPlace(this.db, requestId, input.placeId));
      if (already) throw alreadySuggested(already.id);
      throw error;
    }
    if (input.affiliation !== 'none') {
      this.logger.log(`Suggestion ${row.id} discloses a connection: ${input.affiliation}`);
    }
    return { suggestion: await this.one(row, authorId), created: true };
  }

  /** A request's suggestions, best first (PRD §9; ties to the newer). */
  async listForRequest(requestId: string, viewerId: string | null): Promise<SuggestionDto[]> {
    const request = await this.requests.findForSuggestions(requestId);
    if (!request) throw new NotFoundException('No such request.');
    const rows = await this.db
      .select()
      .from(suggestions)
      .where(and(eq(suggestions.requestId, requestId), eq(suggestions.status, 'visible')))
      .orderBy(desc(suggestions.score), desc(suggestions.id))
      .limit(MAX_LISTED);
    return this.toDtos(rows, request, viewerId);
  }

  /** What locals said about a place in their suggestions, best first (PLACE-02). */
  async quotesForPlace(placeId: string): Promise<PlaceQuoteDto[]> {
    const rows = await this.db
      .select()
      .from(suggestions)
      .where(and(eq(suggestions.placeId, placeId), eq(suggestions.status, 'visible')))
      .orderBy(desc(suggestions.score), desc(suggestions.id))
      .limit(MAX_QUOTES);
    const people = await this.users.people(rows.map((row) => row.authorId));
    return rows.flatMap((row) => {
      const author = people.get(row.authorId);
      if (!author) return [];
      return [
        {
          id: row.id,
          requestId: row.requestId,
          body: row.body,
          knowledgeSource: row.knowledgeSource,
          affiliation: row.affiliation,
          author,
          createdAt: row.createdAt.toISOString(),
        },
      ];
    });
  }

  /**
   * Marks a suggestion helpful for this person, or takes the mark back
   * (ANS-04). Once per person; repeating changes nothing. The vote's weight is
   * fixed when cast (PRD §9), and the suggestion's score follows.
   */
  async setHelpful(userId: string, suggestionId: string, helpful: boolean): Promise<SuggestionVoteDto> {
    return this.db.transaction(async (tx) => {
      // Locked, so votes on one suggestion are counted one after the other.
      const [row] = await tx
        .select({ id: suggestions.id, authorId: suggestions.authorId })
        .from(suggestions)
        .where(and(eq(suggestions.id, suggestionId), eq(suggestions.status, 'visible')))
        .for('update');
      if (!row) throw new NotFoundException('No such suggestion.');
      if (row.authorId === userId) throw suggestionError(403, 'own_suggestion');

      if (helpful) {
        const voter = await this.users.findById(userId, tx);
        if (!voter) throw new NotFoundException('No such account.');
        const weight = voteWeight({
          accountCreatedAt: voter.createdAt,
          phoneVerified: voter.phoneVerifiedAt !== null,
          // Local reputation arrives with REP-01 and business links with R2 (S08, S12).
          localReputation: 0,
          linkedToPlace: false,
        });
        await tx.insert(suggestionVotes).values({ userId, suggestionId, weight }).onConflictDoNothing();
      } else {
        await tx
          .delete(suggestionVotes)
          .where(and(eq(suggestionVotes.userId, userId), eq(suggestionVotes.suggestionId, suggestionId)));
      }
      return { helpfulCount: await this.rescore(tx, suggestionId), helpfulByViewer: helpful };
    });
  }

  /**
   * Recounts the votes and works the score out again (PRD §9). Answers the
   * number of votes. Outcomes, acceptance, confirmations and the suggester's
   * reputation join the inputs with ANS-05 and REP-01 (S08).
   */
  private async rescore(tx: Executor, suggestionId: string): Promise<number> {
    const [totals] = await tx
      .select({
        count: sql<number>`count(*)::int`,
        weights: sql<number>`coalesce(sum(${suggestionVotes.weight}), 0)::float8`,
      })
      .from(suggestionVotes)
      .where(eq(suggestionVotes.suggestionId, suggestionId));
    const score = suggestionScore({
      worked: false,
      accepted: false,
      confirmationsFromOthers: 0,
      voteWeights: totals.weights,
      suggesterReputation: 0,
      reportsUpheld: 0,
    });
    await tx
      .update(suggestions)
      .set({ helpfulCount: totals.count, score })
      .where(eq(suggestions.id, suggestionId));
    return totals.count;
  }

  /**
   * At most SUGGESTIONS_PER_HOUR in any hour, and SUGGESTIONS_PER_REQUEST on
   * one request. A lock per person makes two posts at once count one after the other.
   */
  private async checkLimits(tx: Executor, authorId: string, requestId: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`suggestions:${authorId}`}, 0))`);
    const [onRequest] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(suggestions)
      .where(
        and(
          eq(suggestions.authorId, authorId),
          eq(suggestions.requestId, requestId),
          eq(suggestions.status, 'visible'),
        ),
      );
    if (onRequest.count >= SUGGESTIONS_PER_REQUEST) throw suggestionError(409, 'too_many_on_request');
    const recent = await tx
      .select({ createdAt: suggestions.createdAt })
      .from(suggestions)
      .where(
        and(eq(suggestions.authorId, authorId), gt(suggestions.createdAt, sql`now() - interval '1 hour'`)),
      )
      .orderBy(desc(suggestions.createdAt))
      .limit(SUGGESTIONS_PER_HOUR);
    if (recent.length < SUGGESTIONS_PER_HOUR) return;
    const oldest = recent[recent.length - 1].createdAt.getTime();
    throw new TooManyRequestsException(Math.max(1, Math.ceil((oldest + 3_600_000 - Date.now()) / 1000)));
  }

  private async findByClientRef(authorId: string, clientRef: string): Promise<Suggestion | undefined> {
    const [row] = await this.db
      .select()
      .from(suggestions)
      .where(and(eq(suggestions.authorId, authorId), eq(suggestions.clientRef, clientRef)))
      .limit(1);
    return row;
  }

  private async findForPlace(executor: Executor, requestId: string, placeId: string) {
    const [row] = await executor
      .select({ id: suggestions.id })
      .from(suggestions)
      .where(
        and(
          eq(suggestions.requestId, requestId),
          eq(suggestions.placeId, placeId),
          eq(suggestions.status, 'visible'),
        ),
      )
      .limit(1);
    return row;
  }

  private async one(row: Suggestion, viewerId: string | null): Promise<SuggestionDto> {
    const request = await this.requests.findForSuggestions(row.requestId);
    if (!request) throw new NotFoundException('No such request.');
    const [dto] = await this.toDtos([row], request, viewerId);
    return dto;
  }

  /** Suggestions on one request, with their trust lines. One query per module, whatever the count. */
  private async toDtos(
    rows: Suggestion[],
    request: RequestForSuggestions,
    viewerId: string | null,
  ): Promise<SuggestionDto[]> {
    if (rows.length === 0) return [];
    const authorIds = rows.map((row) => row.authorId);
    const people = await this.users.people(authorIds);
    const homes = await this.users.homeLocalities(authorIds);
    const homeAreas = await this.geo.findAreas([...homes.values()].flatMap((id) => id ?? []));
    const placeMap = await this.places.suggestedPlaces(
      rows.flatMap((row) => row.placeId ?? []),
      request.location,
    );
    const voted = viewerId
      ? new Set(
          (
            await this.db
              .select({ id: suggestionVotes.suggestionId })
              .from(suggestionVotes)
              .where(
                and(
                  eq(suggestionVotes.userId, viewerId),
                  inArray(
                    suggestionVotes.suggestionId,
                    rows.map((row) => row.id),
                  ),
                ),
              )
          ).map((vote) => vote.id),
        )
      : new Set<string>();

    return rows.map((row) => {
      const author = people.get(row.authorId);
      if (!author) throw new Error(`Suggestion ${row.id} refers to a missing author`);
      const homeId = homes.get(row.authorId) ?? null;
      const home = homeId ? homeAreas.get(homeId) : undefined;
      return {
        id: row.id,
        requestId: row.requestId,
        body: row.body,
        place: (row.placeId && placeMap.get(row.placeId)) || null,
        knowledgeSource: row.knowledgeSource,
        affiliation: row.affiliation,
        author,
        trust: {
          distance: home
            ? distanceBand(
                metersBetween(home.locality.centroid, request.location),
                home.locality.id === request.localityId,
              )
            : null,
          // Suggestions that worked for the asker: outcomes arrive with ANS-05 (S08).
          confirmedSuggestions: 0,
        },
        helpfulCount: row.helpfulCount,
        helpfulByViewer: voted.has(row.id),
        createdAt: row.createdAt.toISOString(),
      };
    });
  }
}
