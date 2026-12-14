import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  type createRequestSchema,
  FEED_WINDOW_DAYS,
  type FeedPageDto,
  type LatLng,
  type RequestDto,
  type RequestErrorCode,
  type RequestPageDto,
  type RequestStatus,
  suggestCategories,
  type ValidationIssueDto,
} from '@whereisit/shared-models';
import { and, asc, desc, eq, gt, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { CatalogService } from '../catalog/catalog.service';
import { apiError, invalidFields } from '../common/api-errors';
import { TooManyRequestsException } from '../common/rate-limit';
import { DB, type Database, type Executor, isUniqueViolation } from '../db/database';
import { type Request, requests } from '../db/schema';
import { GeoService } from '../geo/geo.service';
import { MediaService } from '../media/media.service';
import { checkContent } from '../moderation/content-checks';
import { UsersService } from '../users/users.service';

export type NewRequest = z.output<typeof createRequestSchema>;

/** ASK-04: 5 requests per hour per person, counted from the table so it survives restarts. */
export const REQUESTS_PER_HOUR = 5;

/** Statuses anyone can see in lists. Closed and removed requests are left out. */
const LISTED: RequestStatus[] = ['open', 'answered', 'resolved'];

/** Requests still looking for suggestions (ANS-01, FEED-01). */
export const TAKING_SUGGESTIONS: RequestStatus[] = ['open', 'answered'];

/** What the suggestions module needs to know about a request. */
export interface RequestForSuggestions {
  id: string;
  authorId: string;
  status: RequestStatus;
  cityId: string;
  localityId: string;
  /** The locality's centre: public, unlike anyone's position. */
  location: LatLng;
}

export interface NearbyQuery {
  /** The centre of the area being browsed. */
  from: LatLng;
  radiusMeters: number;
  categoryIds?: readonly string[];
  cursor?: string;
  limit: number;
}

/**
 * Owns the `requests` table: posting (ASK-01) with its limits and checks
 * (ASK-04), and reading requests for a locality.
 */
@Injectable()
export class RequestsService {
  private readonly logger = new Logger('Requests');

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly users: UsersService,
    private readonly geo: GeoService,
    private readonly catalog: CatalogService,
    private readonly media: MediaService,
  ) {}

  /**
   * Posts a request. A repeat with the same `clientRef` answers with the
   * request already posted (`created: false`) and counts nothing again.
   */
  async create(authorId: string, input: NewRequest): Promise<{ request: RequestDto; created: boolean }> {
    const existing = await this.findByClientRef(authorId, input.clientRef);
    if (existing) return { request: await this.toDto(existing), created: false };

    const author = await this.users.findById(authorId);
    if (!author?.displayName) {
      throw requestError(400, 'name_required', 'Add your name before you post a request.');
    }

    const content = checkContent([
      { path: 'title', value: input.title },
      { path: 'body', value: input.body },
    ]);
    if (content.blocked.length > 0) {
      throw invalidFields(
        content.blocked.map((path) => ({ path, message: 'Remove the offensive words' })),
        'content_not_allowed' satisfies RequestErrorCode,
      );
    }

    const issues: ValidationIssueDto[] = [];
    const area = await this.geo.findArea(input.localityId, { activeOnly: true });
    if (!area) issues.push({ path: 'localityId', message: 'Choose an area from the list' });
    const categoryId = await this.categoryFor(input, issues);
    if (issues.length > 0 || !area) throw invalidFields(issues);

    let row: Request;
    try {
      row = await this.db.transaction(async (tx) => {
        await this.checkRateLimit(tx, authorId);
        if (input.photoId && !(await this.media.attach(input.photoId, authorId, 'request_photo', tx))) {
          throw invalidFields([{ path: 'photoId', message: 'Add the photo again' }]);
        }
        const [inserted] = await tx
          .insert(requests)
          .values({
            authorId,
            clientRef: input.clientRef,
            cityId: area.city.id,
            localityId: area.locality.id,
            location: area.locality.centroid,
            title: input.title,
            body: input.body,
            categoryId,
            urgency: input.urgency,
            budgetInr: input.budgetInr,
            photoId: input.photoId,
            flags: content.flags,
          })
          .returning();
        return inserted;
      });
    } catch (error) {
      // The same post arrived twice at once: the other one won.
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.findByClientRef(authorId, input.clientRef);
      if (!winner) throw error;
      return { request: await this.toDto(winner), created: false };
    }
    if (row.flags.length > 0) {
      this.logger.log(`Request ${row.id} flagged for review: ${row.flags.join(', ')}`);
    }
    return { request: await this.toDto(row), created: true };
  }

  /** Requests in a locality, newest first. */
  async listForLocality(
    localityId: string,
    { cursor, limit }: { cursor?: string; limit: number },
  ): Promise<RequestPageDto> {
    const rows = await this.db
      .select()
      .from(requests)
      .where(
        and(
          eq(requests.localityId, localityId),
          inArray(requests.status, LISTED),
          // Ids are UUID v7, so they sort by time: the cursor is the last id seen.
          cursor ? lt(requests.id, cursor) : undefined,
        ),
      )
      .orderBy(desc(requests.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    return {
      items: await this.toDtos(page),
      nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    };
  }

  /** One request. Removed ones are gone for everyone. */
  async get(id: string): Promise<RequestDto> {
    const [row] = await this.db.select().from(requests).where(eq(requests.id, id)).limit(1);
    if (!row || row.status === 'removed') throw new NotFoundException('No such request.');
    return this.toDto(row);
  }

  /** A request that isn't removed, as the suggestions module needs it. */
  async findForSuggestions(id: string): Promise<RequestForSuggestions | undefined> {
    const [row] = await this.db
      .select({
        id: requests.id,
        authorId: requests.authorId,
        status: requests.status,
        cityId: requests.cityId,
        localityId: requests.localityId,
        location: requests.location,
      })
      .from(requests)
      .where(eq(requests.id, id))
      .limit(1);
    return row && row.status !== 'removed' ? row : undefined;
  }

  /** Counts a new suggestion, in the transaction that adds it. The first one makes the request `answered`. */
  async suggestionAdded(id: string, tx: Executor): Promise<void> {
    await tx
      .update(requests)
      .set({
        suggestionsCount: sql`${requests.suggestionsCount} + 1`,
        status: sql`case when ${requests.status} = 'open' then 'answered'::request_status else ${requests.status} end`,
      })
      .where(eq(requests.id, id));
  }

  /**
   * "Can you help?" (FEED-01): requests still taking suggestions within the
   * radius, unanswered first, then newest first. A request leaves the feed
   * after its urgency's window (FEED_WINDOW_DAYS). With categories, only
   * those, plus requests without a category.
   */
  async nearby({ from, radiusMeters, categoryIds, cursor, limit }: NearbyQuery): Promise<FeedPageDto> {
    const point = sql`ST_SetSRID(ST_MakePoint(${from.lng}, ${from.lat}), 4326)::geography`;
    const answered = sql<boolean>`(${requests.suggestionsCount} > 0)`;
    const window = sql`make_interval(days => case ${requests.urgency}
      when 'today' then ${FEED_WINDOW_DAYS.today}::int
      when 'this_week' then ${FEED_WINDOW_DAYS.this_week}::int
      else ${FEED_WINDOW_DAYS.whenever}::int end)`;
    // The cursor is the last item seen: its bucket (0 unanswered, 1 answered) and id.
    const after = cursor ? { answered: cursor.startsWith('1.'), id: cursor.slice(2) } : null;
    const rows = await this.db
      .select({
        request: requests,
        answered,
        distance: sql<number>`ST_Distance(${requests.location}::geography, ${point})`,
      })
      .from(requests)
      .where(
        and(
          inArray(requests.status, TAKING_SUGGESTIONS),
          sql`ST_DWithin(${requests.location}::geography, ${point}, ${radiusMeters})`,
          sql`${requests.createdAt} > now() - ${window}`,
          categoryIds?.length
            ? or(inArray(requests.categoryId, [...categoryIds]), isNull(requests.categoryId))
            : undefined,
          after
            ? after.answered
              ? and(gt(requests.suggestionsCount, 0), lt(requests.id, after.id))
              : or(
                  and(eq(requests.suggestionsCount, 0), lt(requests.id, after.id)),
                  gt(requests.suggestionsCount, 0),
                )
            : undefined,
        ),
      )
      // false sorts before true: unanswered first. Ids are UUID v7: newest first.
      .orderBy(asc(answered), desc(requests.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const dtos = await this.toDtos(page.map((row) => row.request));
    const last = page[page.length - 1];
    return {
      items: dtos.map((dto, i) => ({
        ...dto,
        distanceMeters: Math.round(page[i].distance / 100) * 100,
      })),
      nextCursor: rows.length > limit ? `${last.answered ? 1 : 0}.${last.request.id}` : null,
    };
  }

  /** The chosen category, or one suggested from the text when the app sent none. */
  private async categoryFor(input: NewRequest, issues: ValidationIssueDto[]): Promise<string | null> {
    if (input.categoryId === null) return null;
    if (input.categoryId !== undefined) {
      const chosen = await this.catalog.findActive(input.categoryId);
      if (!chosen) issues.push({ path: 'categoryId', message: 'Choose a category from the list' });
      return chosen?.id ?? null;
    }
    const [suggested] = suggestCategories(
      `${input.title}\n${input.body ?? ''}`,
      await this.catalog.listActiveCategories(),
      1,
    );
    return suggested?.id ?? null;
  }

  /**
   * At most REQUESTS_PER_HOUR in any hour. A lock per author makes two posts
   * at the same moment count one after the other.
   */
  private async checkRateLimit(tx: Executor, authorId: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`requests:${authorId}`}, 0))`);
    const recent = await tx
      .select({ createdAt: requests.createdAt })
      .from(requests)
      .where(
        and(
          eq(requests.authorId, authorId),
          gt(requests.createdAt, sql`now() - interval '1 hour'`),
        ),
      )
      .orderBy(desc(requests.createdAt))
      .limit(REQUESTS_PER_HOUR);
    if (recent.length < REQUESTS_PER_HOUR) return;
    // Posting opens again an hour after the oldest of the last few.
    const oldest = recent[recent.length - 1].createdAt.getTime();
    throw new TooManyRequestsException(
      Math.max(1, Math.ceil((oldest + 3_600_000 - Date.now()) / 1000)),
    );
  }

  private async findByClientRef(authorId: string, clientRef: string): Promise<Request | undefined> {
    const [row] = await this.db
      .select()
      .from(requests)
      .where(and(eq(requests.authorId, authorId), eq(requests.clientRef, clientRef)))
      .limit(1);
    return row;
  }

  private async toDto(row: Request): Promise<RequestDto> {
    const [dto] = await this.toDtos([row]);
    return dto;
  }

  /** One query per module for the whole page, whatever its length. */
  private async toDtos(rows: Request[]): Promise<RequestDto[]> {
    if (rows.length === 0) return [];
    const people = await this.users.people(rows.map((r) => r.authorId));
    const areas = await this.geo.findAreas(rows.map((r) => r.localityId));
    const categories = await this.catalog.findRefs(rows.flatMap((r) => r.categoryId ?? []));
    const photos = await this.media.findReady(rows.flatMap((r) => r.photoId ?? []));
    return rows.map((row) => {
      const area = areas.get(row.localityId);
      const author = people.get(row.authorId);
      if (!area || !author) throw new Error(`Request ${row.id} refers to a missing area or author`);
      return {
        id: row.id,
        title: row.title,
        body: row.body,
        category: (row.categoryId && categories.get(row.categoryId)) || null,
        area,
        urgency: row.urgency,
        budgetInr: row.budgetInr,
        photo: (row.photoId && photos.get(row.photoId)) || null,
        status: row.status,
        author,
        suggestionsCount: row.suggestionsCount,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }
}

function requestError(status: number, code: RequestErrorCode, message: string) {
  return apiError(status, code, message);
}
