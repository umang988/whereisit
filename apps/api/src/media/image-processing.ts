import type { MediaPurpose } from '@whereisit/shared-models';
import sharp from 'sharp';

/** Formats people's photos arrive in. Anything else is refused, whatever its name or type says. */
const READABLE_FORMATS = new Set(['jpeg', 'png', 'webp']);

/** About 50 megapixels: larger than any phone photo, small enough to keep memory bounded. */
const MAX_INPUT_PIXELS = 50_000_000;

/** Request photos keep their shape within this box; profile photos are cropped square. */
const REQUEST_PHOTO_MAX_SIDE = 1600;
const AVATAR_SIDE = 512;

export interface ProcessedImage {
  data: Buffer;
  contentType: 'image/webp';
  width: number;
  height: number;
}

/** The upload isn't an image we can read. */
export class NotAnImageError extends Error {
  override readonly name = 'NotAnImageError';
}

/**
 * Makes an uploaded image safe to publish: turns it the right way up from its
 * EXIF orientation, resizes it, and re-encodes it as WebP. Re-encoding keeps
 * the pixels only, so EXIF (including GPS), XMP, IPTC and comments are all
 * gone. The format is read from the bytes, never from the declared type.
 */
export async function processImage(input: Buffer, purpose: MediaPurpose): Promise<ProcessedImage> {
  let format: string | undefined;
  try {
    ({ format } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata());
  } catch (error) {
    throw new NotAnImageError(error instanceof Error ? error.message : String(error));
  }
  if (!format || !READABLE_FORMATS.has(format)) {
    throw new NotAnImageError(`Unsupported format: ${format ?? 'unknown'}`);
  }

  // `failOn: 'error'`: phones sometimes write files with small faults that still decode fine.
  const image = sharp(input, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS }).rotate();
  const resized =
    purpose === 'avatar'
      ? image.resize(AVATAR_SIDE, AVATAR_SIDE, { fit: 'cover', position: 'attention' })
      : image.resize(REQUEST_PHOTO_MAX_SIDE, REQUEST_PHOTO_MAX_SIDE, {
          fit: 'inside',
          withoutEnlargement: true,
        });
  try {
    // No withMetadata()/keepMetadata(): sharp writes none by default.
    const { data, info } = await resized
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    return { data, contentType: 'image/webp', width: info.width, height: info.height };
  } catch (error) {
    throw new NotAnImageError(error instanceof Error ? error.message : String(error));
  }
}
