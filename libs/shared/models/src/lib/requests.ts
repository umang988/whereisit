import { z } from 'zod';
import type { CategoryRefDto } from './catalog';
import type { AreaDto } from './geo';
import type { MediaDto } from './media';
import type { PersonDto } from './users';

/** How soon the asker needs it (ASK-01). It also sets when "Did it work out?" is asked. */
export const URGENCIES = ['today', 'this_week', 'whenever'] as const;
export type Urgency = (typeof URGENCIES)[number];

export const REQUEST_STATUSES = ['open', 'answered', 'resolved', 'closed', 'removed'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Title length, after spaces are tidied (ASK-01). */
export const REQUEST_TITLE_MIN = 10;
export const REQUEST_TITLE_MAX = 140;
export const REQUEST_BODY_MAX = 2000;
/** ₹1 crore: anything above is a typo. */
export const REQUEST_BUDGET_MAX_INR = 10_000_000;

/** One line: trimmed, runs of spaces collapsed. */
function oneLine(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** Paragraphs kept: spaces collapsed within lines, at most one blank line in a row. */
function paragraphs(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const requestTitleSchema = z
  .string()
  .max(REQUEST_TITLE_MAX * 4)
  .transform(oneLine)
  .pipe(
    z
      .string()
      .min(REQUEST_TITLE_MIN, `Use at least ${REQUEST_TITLE_MIN} characters`)
      .max(REQUEST_TITLE_MAX, `Use ${REQUEST_TITLE_MAX} characters or fewer`),
  );

/** Optional details. Empty means none. */
export const requestBodySchema = z
  .string()
  .max(REQUEST_BODY_MAX * 2)
  .transform(paragraphs)
  .pipe(z.string().max(REQUEST_BODY_MAX, `Use ${REQUEST_BODY_MAX} characters or fewer`))
  .transform((value) => value || null)
  .nullable()
  .default(null);

/** Posts a request (ASK-01). */
export const createRequestSchema = z.object({
  /**
   * Made by the app once per draft. Posting again with the same value (a retry
   * after a lost answer, a double tap) returns the request already posted.
   */
  clientRef: z.uuid(),
  title: requestTitleSchema,
  body: requestBodySchema,
  /**
   * The category the person chose or accepted; null for none. Leave it out
   * and the API suggests one from the text.
   */
  categoryId: z.uuid().nullable().optional(),
  /** Where to ask. People nearby see the locality, never an address. */
  localityId: z.uuid(),
  urgency: z.enum(URGENCIES),
  budgetInr: z
    .number()
    .int('Enter a whole number of rupees')
    .min(1, 'Enter an amount, or remove the budget')
    .max(REQUEST_BUDGET_MAX_INR, 'That budget looks too large')
    .nullable()
    .default(null),
  /** An uploaded, completed image (purpose `request_photo`). */
  photoId: z.uuid().nullable().default(null),
});
export type CreateRequestRequest = z.input<typeof createRequestSchema>;

/** Requests in one locality, newest first. Pass `nextCursor` back as `cursor` for more. */
export const listRequestsQuerySchema = z.object({
  localityId: z.uuid(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
/** What a client sends (the query string carries strings; the schema coerces them). */
export interface ListRequestsQuery {
  localityId: string;
  cursor?: string;
  /** 1 to 50; 20 when left out. */
  limit?: number;
}

/** A request as anyone sees it. The asker's coordinates are never included. */
export interface RequestDto {
  id: string;
  title: string;
  body: string | null;
  category: CategoryRefDto | null;
  area: AreaDto;
  urgency: Urgency;
  budgetInr: number | null;
  photo: MediaDto | null;
  status: RequestStatus;
  author: PersonDto;
  createdAt: string;
}

export interface RequestPageDto {
  items: RequestDto[];
  /** Null on the last page. */
  nextCursor: string | null;
}

export type RequestErrorCode =
  /** Profanity in the title or details; `issues` says which field. */
  | 'content_not_allowed'
  /** The asker has no name yet; people see it with the request. */
  | 'name_required';
