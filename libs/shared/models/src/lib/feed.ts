import { z } from 'zod';
import type { RequestDto, Urgency } from './requests';

export const FEED_RADIUS_KM_DEFAULT = 5;
export const FEED_RADIUS_KM_MAX = 25;

/**
 * How long a request stays in the "Can you help?" feed, by urgency. After
 * that it is probably sorted or forgotten; links and search still reach it.
 */
export const FEED_WINDOW_DAYS: Record<Urgency, number> = { today: 2, this_week: 8, whenever: 30 };

/** Comma-separated in the query string. */
const idList = z
  .string()
  .max(37 * 30)
  .transform((value) => value.split(',').filter(Boolean))
  .pipe(z.array(z.uuid()).max(30));

/**
 * "Can you help?" (FEED-01): open requests near an area, unanswered first,
 * then newest first. With `categoryIds`, only requests in those categories,
 * plus requests without one (they could be about anything). Pass `nextCursor`
 * back as `cursor` for more.
 */
export const feedQuerySchema = z.object({
  /** The area being browsed: distances are from its centre. */
  localityId: z.uuid(),
  radiusKm: z.coerce.number().int().min(1).max(FEED_RADIUS_KM_MAX).default(FEED_RADIUS_KM_DEFAULT),
  categoryIds: idList.optional(),
  /** Opaque: the `nextCursor` of the previous page. */
  cursor: z
    .string()
    .regex(/^[01]\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export interface FeedQuery {
  localityId: string;
  /** 1 to 25; 5 when left out. */
  radiusKm?: number;
  /** Categories the person knows about. All when left out or empty. */
  categoryIds?: readonly string[];
  cursor?: string;
  /** 1 to 50; 20 when left out. */
  limit?: number;
}

/** A request in the feed. */
export interface FeedItemDto extends RequestDto {
  /** Between the centres of the area browsed and the request's area, rounded to 100 m. */
  distanceMeters: number;
}

export interface FeedPageDto {
  items: FeedItemDto[];
  /** Null on the last page. */
  nextCursor: string | null;
}
