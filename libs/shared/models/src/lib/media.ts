import { z } from 'zod';

/** What an uploaded image is for. Each purpose has its own size and crop. */
export const MEDIA_PURPOSES = ['request_photo', 'avatar', 'place_photo'] as const;
export type MediaPurpose = (typeof MEDIA_PURPOSES)[number];

/** Image types the API accepts. The app converts other photos to JPEG before uploading. */
export const UPLOAD_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number];

/** Largest file the API accepts, before it is resized. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Asks for a place to upload one image to. */
export const createUploadSchema = z.object({
  purpose: z.enum(MEDIA_PURPOSES),
  contentType: z.enum(UPLOAD_CONTENT_TYPES, 'Choose a JPEG, PNG or WebP photo'),
  byteSize: z
    .number()
    .int()
    .min(1, 'This file is empty')
    .max(MAX_UPLOAD_BYTES, 'This photo is too large'),
});
export type CreateUploadRequest = z.input<typeof createUploadSchema>;

/**
 * Where to upload: send the file's bytes with `PUT` to `url`, with exactly
 * these headers, before `expiresAt`. Then call complete with `mediaId`.
 */
export interface MediaUploadDto {
  mediaId: string;
  url: string;
  headers: Record<string, string>;
  expiresAt: string;
}

/**
 * A processed image that anyone may see: resized, re-encoded, and stripped of
 * its metadata (including GPS), so it never carries the uploader's location.
 */
export interface MediaDto {
  id: string;
  url: string;
  width: number;
  height: number;
}

export type MediaErrorCode =
  /** Complete was called before the upload arrived. Upload again, then complete. */
  | 'upload_missing'
  /** The uploaded file isn't a JPEG, PNG or WebP image the API can read. */
  | 'not_an_image';
