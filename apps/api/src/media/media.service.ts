import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  type CreateUploadRequest,
  MAX_UPLOAD_BYTES,
  type MediaDto,
  type MediaErrorCode,
  type MediaPurpose,
  type MediaUploadDto,
} from '@whereisit/shared-models';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { apiError } from '../common/api-errors';
import { type RateLimit, RateLimiter } from '../common/rate-limit';
import { DB, type Database, type Executor } from '../db/database';
import { type Media, media } from '../db/schema';
import { NotAnImageError, processImage } from './image-processing';
import { ObjectStorage, publicKey, uploadKey } from './object-storage';

/** How long an upload URL works. Long enough for a slow connection, short enough to be useless later. */
export const UPLOAD_URL_TTL_SECONDS = 10 * 60;

/** Per person: generous for retries, tight enough that nobody fills the bucket. */
export const MEDIA_LIMITS = {
  uploads: { limit: 30, windowSeconds: 3600 },
} satisfies Record<string, RateLimit>;

const MESSAGES: Record<MediaErrorCode, string> = {
  upload_missing: "The photo hasn't arrived. Upload it again.",
  not_an_image: "This file isn't a photo we can use. Choose a JPEG, PNG or WebP photo.",
};

function mediaError(status: number, code: MediaErrorCode) {
  return apiError(status, code, MESSAGES[code]);
}

/**
 * Owns the `media` table. The app uploads to storage through a signed URL,
 * then asks to complete the upload: the image is checked, re-encoded without
 * metadata and published. Until the worker exists (S08) that happens here,
 * within the complete call.
 */
@Injectable()
export class MediaService {
  private readonly logger = new Logger('Media');

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly storage: ObjectStorage,
    private readonly limiter: RateLimiter,
  ) {}

  async createUpload(ownerId: string, request: CreateUploadRequest): Promise<MediaUploadDto> {
    await this.limiter.consume(`media:upload:${ownerId}`, MEDIA_LIMITS.uploads);
    const [row] = await this.db
      .insert(media)
      .values({
        ownerId,
        purpose: request.purpose,
        declaredType: request.contentType,
        declaredBytes: request.byteSize,
      })
      .returning();
    const expiresAt = new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000);
    const { url, headers } = await this.storage.presignUpload(
      uploadKey(row.id),
      request.contentType,
      request.byteSize,
      expiresAt,
    );
    return { mediaId: row.id, url, headers, expiresAt: expiresAt.toISOString() };
  }

  /**
   * Processes an uploaded image and publishes it. Safe to call again: a
   * finished image is returned as it is.
   */
  async complete(ownerId: string, mediaId: string): Promise<MediaDto> {
    const row = await this.findOwned(ownerId, mediaId);
    if (!row || row.status === 'deleted') throw new NotFoundException('No such upload.');
    if (row.status === 'ready') return this.toDto(row);
    if (row.status === 'rejected') throw mediaError(400, 'not_an_image');

    const rawKey = uploadKey(row.id);
    const size = await this.storage.size(rawKey);
    if (size === null) throw mediaError(409, 'upload_missing');

    let processed;
    try {
      // Storage enforces the signed size; this guards against a storage that doesn't.
      if (size > MAX_UPLOAD_BYTES) throw new NotAnImageError(`Too large: ${size} bytes`);
      processed = await processImage(await this.storage.read(rawKey), row.purpose);
    } catch (error) {
      if (!(error instanceof NotAnImageError)) throw error;
      this.logger.warn(`Upload ${row.id} rejected: ${error.message}`);
      await this.db.update(media).set({ status: 'rejected' }).where(eq(media.id, row.id));
      await this.storage.remove(rawKey);
      throw mediaError(400, 'not_an_image');
    }

    const objectKey = publicKey(row.id);
    await this.storage.write(objectKey, processed.data, processed.contentType);
    const [ready] = await this.db
      .update(media)
      .set({
        status: 'ready',
        objectKey,
        width: processed.width,
        height: processed.height,
        byteSize: processed.data.length,
      })
      .where(and(eq(media.id, row.id), eq(media.status, 'pending')))
      .returning();
    // The raw file may hold a location: it goes as soon as the clean copy exists.
    await this.storage.remove(rawKey);
    // Null when a parallel call finished first: answer with its result.
    const finished = ready ?? (await this.findOwned(ownerId, mediaId));
    if (!finished || finished.status !== 'ready') throw new NotFoundException('No such upload.');
    return this.toDto(finished);
  }

  /**
   * Hands a ready image to a request or a profile, once. Null when it isn't
   * the owner's, isn't ready, is for another purpose, or is already used.
   */
  async attach(
    mediaId: string,
    ownerId: string,
    purpose: MediaPurpose,
    executor: Executor = this.db,
  ): Promise<Media | null> {
    const [row] = await executor
      .update(media)
      .set({ attachedAt: new Date() })
      .where(
        and(
          eq(media.id, mediaId),
          eq(media.ownerId, ownerId),
          eq(media.purpose, purpose),
          eq(media.status, 'ready'),
          isNull(media.attachedAt),
        ),
      )
      .returning();
    return row ?? null;
  }

  /** Unpublishes an image, such as a replaced profile photo. */
  async discard(mediaId: string): Promise<void> {
    const [row] = await this.db
      .update(media)
      .set({ status: 'deleted' })
      .where(eq(media.id, mediaId))
      .returning();
    if (row?.objectKey) await this.storage.remove(row.objectKey);
  }

  /** Ready images by id. Ids of images that aren't ready are left out. */
  async findReady(ids: readonly string[]): Promise<Map<string, MediaDto>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.db
      .select()
      .from(media)
      .where(and(inArray(media.id, unique), eq(media.status, 'ready')));
    return new Map(rows.map((row) => [row.id, this.toDto(row)]));
  }

  toDto(row: Media): MediaDto {
    if (!row.objectKey || row.width === null || row.height === null) {
      throw new Error(`Media ${row.id} is not ready`);
    }
    return {
      id: row.id,
      url: this.storage.publicUrl(row.objectKey),
      width: row.width,
      height: row.height,
    };
  }

  private async findOwned(ownerId: string, mediaId: string): Promise<Media | undefined> {
    const [row] = await this.db
      .select()
      .from(media)
      .where(and(eq(media.id, mediaId), eq(media.ownerId, ownerId)))
      .limit(1);
    return row;
  }
}
