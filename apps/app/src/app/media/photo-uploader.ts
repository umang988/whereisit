import { inject, Injectable } from '@angular/core';
import { ApiError, apiErrorKind, MediaApi } from '@whereisit/api-client';
import type { MediaDto, MediaPurpose, UploadContentType } from '@whereisit/shared-models';
import { firstValueFrom } from 'rxjs';
import type { Messages } from '../i18n/messages';

/** Longest side of a photo prepared on the device. The API resizes to the same. */
export const PHOTO_MAX_SIDE = 1600;

/**
 * What the API accepts (UPLOAD_CONTENT_TYPES and MAX_UPLOAD_BYTES in
 * shared-models, repeated here because the app imports only types from there).
 */
const UPLOADABLE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** The photo can't be sent: its type isn't accepted, or it is too large. */
export class PhotoNotUploadableError extends Error {
  override readonly name = 'PhotoNotUploadableError';
  constructor(readonly reason: 'type' | 'size') {
    super(`Photo not uploadable: ${reason}`);
  }
}

/** Words for a photo that couldn't be added. */
export function photoErrorMessage(error: unknown, m: Messages): string {
  if (error instanceof PhotoNotUploadableError) {
    return error.reason === 'type' ? m.photo.errors.type : m.photo.errors.tooLarge;
  }
  if (error instanceof ApiError && error.code === 'not_an_image') return m.photo.errors.unreadable;
  if (apiErrorKind(error) === 'network') return m.errors.networkShort;
  return m.photo.errors.failed;
}

/** Draws a photo smaller on the device. Replaced in tests, where there is no canvas. */
@Injectable({ providedIn: 'root' })
export class ImagePreparer {
  /**
   * A JPEG at most PHOTO_MAX_SIDE on its longest side, turned the right way
   * up. Much quicker to send on a weak signal than the camera's original, and
   * drawing it again leaves the original's metadata (such as GPS) behind; the
   * API strips it again whatever arrives. Falls back to the original file
   * where the browser can't decode it.
   */
  async prepare(file: Blob): Promise<Blob> {
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      return file;
    }
    try {
      const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return file;
      // JPEG has no transparency: a white background, not black.
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.85),
      );
      return blob ?? file;
    } catch {
      return file;
    } finally {
      bitmap.close();
    }
  }
}

/**
 * Sends a photo: asks the API where to put it, uploads it straight to
 * storage, then has the API process it. Answers with the public image.
 */
@Injectable({ providedIn: 'root' })
export class PhotoUploader {
  private readonly mediaApi = inject(MediaApi);
  private readonly preparer = inject(ImagePreparer);

  prepare(file: Blob): Promise<Blob> {
    return this.preparer.prepare(file);
  }

  async upload(photo: Blob, purpose: MediaPurpose): Promise<MediaDto> {
    if (!UPLOADABLE_TYPES.has(photo.type)) throw new PhotoNotUploadableError('type');
    if (photo.size > MAX_UPLOAD_BYTES) throw new PhotoNotUploadableError('size');
    const ticket = await firstValueFrom(
      this.mediaApi.createUpload({
        purpose,
        contentType: photo.type as UploadContentType,
        byteSize: photo.size,
      }),
    );
    await firstValueFrom(this.mediaApi.upload(ticket, photo));
    return firstValueFrom(this.mediaApi.complete(ticket.mediaId));
  }
}
