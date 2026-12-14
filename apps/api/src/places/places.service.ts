import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  type createPlaceSchema,
  DUPLICATE_RADIUS_METERS,
  type LatLng,
  type NearbyPlaceDto,
  PLACE_SEARCH_RADIUS_METERS,
  type PlaceDto,
  type PlaceErrorCode,
  type PlacePageDto,
  type PlaceStatus,
  type PlaceSummaryDto,
  type PossibleDuplicateErrorDto,
  type SimilarPlaceDto,
  type SuggestedPlaceDto,
} from '@whereisit/shared-models';
import { and, desc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { CatalogService } from '../catalog/catalog.service';
import { apiError, invalidFields } from '../common/api-errors';
import { FieldCipher } from '../common/field-cipher';
import { TooManyRequestsException } from '../common/rate-limit';
import { ENV, type Env } from '../config/env';
import { DB, type Database, type Executor, isUniqueViolation } from '../db/database';
import { type Place, places } from '../db/schema';
import { GeoService } from '../geo/geo.service';
import { MediaService } from '../media/media.service';
import { metersBetween, roundMeters } from '../geo/distance';
import { checkContent } from '../moderation/content-checks';
import {
  nameSimilarity,
  SEARCH_MATCH_THRESHOLD,
  searchScore,
  SIMILAR_NAME_THRESHOLD,
} from './place-names';

export type NewPlace = z.output<typeof createPlaceSchema>;

/** Per person. Generous for a local adding the shops on their street, tight for a spammer. */
export const PLACE_LIMITS = { perHour: 10, perDay: 30 };

/** Similar places offered at most. */
const MAX_CANDIDATES = 3;

/** Statuses a duplicate can have: a closed place may have reopened. */
const MATCHABLE: PlaceStatus[] = ['active', 'closed'];

const MESSAGES: Record<Exclude<PlaceErrorCode, 'content_not_allowed'>, string> = {
  possible_duplicate: 'A place with a similar name is already here. Is it the same place?',
  outside_area: "We don't cover this spot yet. Put the pin in one of our areas.",
};

function pointSql(point: LatLng) {
  return sql`ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geography`;
}

/**
 * Owns the `places` table: adding a place that isn't listed (PLACE-01), with
 * duplicates offered first (PLACE-03), and reading places (PLACE-02).
 */
@Injectable()
export class PlacesService {
  private readonly logger = new Logger('Places');
  private readonly cipher: FieldCipher;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) env: Env,
    private readonly geo: GeoService,
    private readonly catalog: CatalogService,
    private readonly media: MediaService,
  ) {
    this.cipher = new FieldCipher(env.FIELD_ENCRYPTION_KEY);
  }

  /**
   * Adds a place. A repeat with the same `clientRef` answers with the place
   * already added (`created: false`). A similar place within 100 m that the
   * person hasn't said is different stops it with 409 `possible_duplicate`.
   */
  async create(creatorId: string, input: NewPlace): Promise<{ place: PlaceDto; created: boolean }> {
    const existing = await this.findByClientRef(creatorId, input.clientRef);
    if (existing) return { place: await this.toDto(existing), created: false };

    const content = checkContent([
      { path: 'name', value: input.name },
      { path: 'addressText', value: input.addressText },
    ]);
    if (content.blocked.length > 0) {
      throw invalidFields(
        content.blocked.map((path) => ({ path, message: 'Remove the offensive words' })),
        'content_not_allowed' satisfies PlaceErrorCode,
      );
    }
    // A place's phone number belongs in its details, so only links and emails are flagged.
    const flags = content.flags.filter((flag) => flag !== 'phone_number');

    const category = await this.catalog.findActive(input.categoryId);
    if (!category) {
      throw invalidFields([{ path: 'categoryId', message: 'Choose a category from the list' }]);
    }
    const area = await this.geo.findAreaForPin(input.location);
    if (!area) throw apiError(400, 'outside_area' satisfies PlaceErrorCode, MESSAGES.outside_area);

    const candidates = (await this.similar(input.name, input.location)).filter(
      (candidate) => !input.notDuplicateOf.includes(candidate.id),
    );
    if (candidates.length > 0) {
      const extra: Pick<PossibleDuplicateErrorDto, 'candidates'> = { candidates };
      throw apiError(409, 'possible_duplicate' satisfies PlaceErrorCode, MESSAGES.possible_duplicate, extra);
    }

    let row: Place;
    try {
      row = await this.db.transaction(async (tx) => {
        await this.checkRateLimit(tx, creatorId);
        if (input.photoId && !(await this.media.attach(input.photoId, creatorId, 'place_photo', tx))) {
          throw invalidFields([{ path: 'photoId', message: 'Add the photo again' }]);
        }
        const [inserted] = await tx
          .insert(places)
          .values({
            createdBy: creatorId,
            clientRef: input.clientRef,
            cityId: area.city.id,
            localityId: area.locality.id,
            location: input.location,
            name: input.name,
            categoryId: category.id,
            addressText: input.addressText,
            phoneEnc: input.phone ? this.cipher.encrypt(input.phone) : null,
            hours: input.hours,
            photoId: input.photoId,
            flags,
          })
          .returning();
        return inserted;
      });
    } catch (error) {
      // The same add arrived twice at once: the other one won.
      if (!isUniqueViolation(error)) throw error;
      const winner = await this.findByClientRef(creatorId, input.clientRef);
      if (!winner) throw error;
      return { place: await this.toDto(winner), created: false };
    }
    if (row.flags.length > 0) {
      this.logger.log(`Place ${row.id} flagged for review: ${row.flags.join(', ')}`);
    }
    return { place: await this.toDto(row), created: true };
  }

  /**
   * Places within 100 m of the pin whose name is like this one, most alike
   * first (PLACE-03). Merged and removed places are left out.
   */
  async similar(name: string, pin: LatLng): Promise<SimilarPlaceDto[]> {
    const point = pointSql(pin);
    const distance = sql<number>`ST_Distance(${places.location}::geography, ${point})`;
    const nearby = await this.db
      .select({ place: places, distance })
      .from(places)
      .where(
        and(
          inArray(places.status, MATCHABLE),
          sql`ST_DWithin(${places.location}::geography, ${point}, ${DUPLICATE_RADIUS_METERS})`,
        ),
      )
      .orderBy(distance)
      // Even a busy market street has fewer places than this within 100 m.
      .limit(200);
    const alike = nearby
      .map((row) => ({ ...row, score: nameSimilarity(name, row.place.name) }))
      .filter((row) => row.score >= SIMILAR_NAME_THRESHOLD)
      .sort((a, b) => b.score - a.score || a.distance - b.distance)
      .slice(0, MAX_CANDIDATES);
    const summaries = await this.toSummaries(alike.map((row) => row.place));
    return summaries.map((summary, i) => ({
      ...summary,
      distanceMeters: Math.round(alike[i].distance / 5) * 5,
    }));
  }

  /**
   * Active places near a point for picking one to suggest: matching the typed
   * name, best match then nearest first, or with only a category, the nearest
   * in it. Within PLACE_SEARCH_RADIUS_METERS.
   */
  async search(
    from: LatLng,
    { q, categoryId, limit }: { q?: string; categoryId?: string; limit: number },
  ): Promise<NearbyPlaceDto[]> {
    const point = pointSql(from);
    const distance = sql<number>`ST_Distance(${places.location}::geography, ${point})`;
    const nearby = await this.db
      .select({ place: places, distance })
      .from(places)
      .where(
        and(
          eq(places.status, 'active'),
          categoryId ? eq(places.categoryId, categoryId) : undefined,
          sql`ST_DWithin(${places.location}::geography, ${point}, ${PLACE_SEARCH_RADIUS_METERS})`,
        ),
      )
      .orderBy(distance)
      // Names are matched in TypeScript (Hinglish spellings); the nearest few hundred are plenty.
      .limit(q ? 300 : limit);
    const found = q
      ? nearby
          .map((row) => ({ ...row, score: searchScore(q, row.place.name) }))
          .filter((row) => row.score >= SEARCH_MATCH_THRESHOLD)
          .sort((a, b) => b.score - a.score || a.distance - b.distance)
          .slice(0, limit)
      : nearby;
    const summaries = await this.toSummaries(found.map((row) => row.place));
    return summaries.map((summary, i) => ({
      ...summary,
      distanceMeters: roundMeters(found[i].distance, 50),
    }));
  }

  /** True for a place people can suggest now: it exists and is active. */
  async isSuggestable(id: string): Promise<boolean> {
    const [row] = await this.db
      .select({ status: places.status })
      .from(places)
      .where(eq(places.id, id))
      .limit(1);
    return row?.status === 'active';
  }

  /**
   * Places as suggestions show them, by id, with their public phone and the
   * distance from `from` (the request's area centre). Removed ones are left out.
   */
  async suggestedPlaces(ids: readonly string[], from: LatLng): Promise<Map<string, SuggestedPlaceDto>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.db
      .select()
      .from(places)
      .where(and(inArray(places.id, unique), sql`${places.status} <> 'removed'`));
    const summaries = await this.toSummaries(rows);
    return new Map(
      rows.map((row, i) => [
        row.id,
        {
          ...summaries[i],
          phone: row.phoneEnc ? this.cipher.decrypt(row.phoneEnc) : null,
          distanceMeters: roundMeters(metersBetween(from, row.location), 50),
        },
      ]),
    );
  }

  /** One place, as anyone sees it. Removed places are gone for everyone. */
  async get(id: string): Promise<PlaceDto> {
    const [row] = await this.db.select().from(places).where(eq(places.id, id)).limit(1);
    if (!row || row.status === 'removed') throw new NotFoundException('No such place.');
    return this.toDto(row);
  }

  /** Active places in a locality, newest first. */
  async listForLocality(
    localityId: string,
    { cursor, limit }: { cursor?: string; limit: number },
  ): Promise<PlacePageDto> {
    const rows = await this.db
      .select()
      .from(places)
      .where(
        and(
          eq(places.localityId, localityId),
          eq(places.status, 'active'),
          // Ids are UUID v7, so they sort by time: the cursor is the last id seen.
          cursor ? lt(places.id, cursor) : undefined,
        ),
      )
      .orderBy(desc(places.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    return {
      items: await this.toSummaries(page),
      nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    };
  }

  /**
   * At most PLACE_LIMITS.perHour in any hour and perDay in any day. A lock per
   * person makes two adds at the same moment count one after the other.
   */
  private async checkRateLimit(tx: Executor, creatorId: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`places:${creatorId}`}, 0))`);
    const recent = await tx
      .select({ createdAt: places.createdAt })
      .from(places)
      .where(and(eq(places.createdBy, creatorId), gt(places.createdAt, sql`now() - interval '1 day'`)))
      .orderBy(desc(places.createdAt))
      .limit(PLACE_LIMITS.perDay);
    const now = Date.now();
    const inLastHour = recent.filter((row) => row.createdAt.getTime() > now - 3_600_000);
    // Adding opens again when the oldest add in the full window leaves it.
    const opensAt =
      inLastHour.length >= PLACE_LIMITS.perHour
        ? inLastHour[inLastHour.length - 1].createdAt.getTime() + 3_600_000
        : recent.length >= PLACE_LIMITS.perDay
          ? recent[recent.length - 1].createdAt.getTime() + 86_400_000
          : null;
    if (opensAt !== null) {
      throw new TooManyRequestsException(Math.max(1, Math.ceil((opensAt - now) / 1000)));
    }
  }

  private async findByClientRef(creatorId: string, clientRef: string): Promise<Place | undefined> {
    const [row] = await this.db
      .select()
      .from(places)
      .where(and(eq(places.createdBy, creatorId), eq(places.clientRef, clientRef)))
      .limit(1);
    return row;
  }

  private async toDto(row: Place): Promise<PlaceDto> {
    const area = await this.geo.findArea(row.localityId);
    const categories = await this.catalog.findRefs([row.categoryId]);
    const photos = await this.media.findReady(row.photoId ? [row.photoId] : []);
    const category = categories.get(row.categoryId);
    if (!area || !category) throw new Error(`Place ${row.id} refers to a missing area or category`);
    return {
      id: row.id,
      name: row.name,
      category,
      area,
      location: row.location,
      addressText: row.addressText,
      phone: row.phoneEnc ? this.cipher.decrypt(row.phoneEnc) : null,
      hours: row.hours,
      photo: (row.photoId && photos.get(row.photoId)) || null,
      status: row.status,
      mergedIntoId: row.mergedIntoId,
      confirmationsCount: row.confirmationsCount,
      lastConfirmedAt: row.lastConfirmedAt?.toISOString() ?? null,
      checkedAt: row.checkedAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    };
  }

  /** One query per module for the whole list, whatever its length. Phone numbers stay encrypted. */
  private async toSummaries(rows: Place[]): Promise<PlaceSummaryDto[]> {
    if (rows.length === 0) return [];
    const areas = await this.geo.findAreas(rows.map((r) => r.localityId));
    const categories = await this.catalog.findRefs(rows.map((r) => r.categoryId));
    const photos = await this.media.findReady(rows.flatMap((r) => r.photoId ?? []));
    return rows.map((row) => {
      const area = areas.get(row.localityId);
      const category = categories.get(row.categoryId);
      if (!area || !category) throw new Error(`Place ${row.id} refers to a missing area or category`);
      return {
        id: row.id,
        name: row.name,
        category,
        localityName: area.locality.name,
        location: row.location,
        photo: (row.photoId && photos.get(row.photoId)) || null,
        status: row.status,
        confirmationsCount: row.confirmationsCount,
      };
    });
  }
}
