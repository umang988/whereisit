import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/** Where the app sends an upload, and how. */
export interface PresignedUpload {
  url: string;
  /** Headers the upload must carry exactly (the signature covers them). */
  headers: Record<string, string>;
}

/** Processed images are public; their files never change, so they cache for a year. */
export const PUBLIC_CACHE_CONTROL = 'public, max-age=31536000, immutable';

/**
 * Raw uploads, which can carry the uploader's location in their metadata.
 * Never public; deleted once processed.
 */
export const uploadKey = (mediaId: string) => `uploads/${mediaId}`;
/** Processed images: re-encoded without metadata, safe to publish. */
export const publicKey = (mediaId: string) => `m/${mediaId}.webp`;

/**
 * Object storage for images. The app uploads straight to it through a
 * short-lived signed URL, so files don't pass through the API on the way in.
 * Only keys under `m/` may be publicly readable.
 */
export abstract class ObjectStorage {
  /** A URL the app can PUT exactly `byteSize` bytes of `contentType` to, until `expiresAt`. */
  abstract presignUpload(
    key: string,
    contentType: string,
    byteSize: number,
    expiresAt: Date,
  ): Promise<PresignedUpload>;
  /** The object's size in bytes, or null when there is no such object. */
  abstract size(key: string): Promise<number | null>;
  abstract read(key: string): Promise<Buffer>;
  abstract write(key: string, body: Buffer, contentType: string): Promise<void>;
  /** Deletes the object; nothing happens if it doesn't exist. */
  abstract remove(key: string): Promise<void>;
  /** The public URL of a processed image. */
  abstract publicUrl(key: string): string;
}

/** Keys this storage accepts. Anything else (such as `../`) is refused before it reaches the disk. */
const LOCAL_KEY = /^(uploads\/[0-9a-f-]{36}|m\/[0-9a-f-]{36}\.webp)$/;

/** What the signature of a local upload URL covers. */
export interface LocalUploadGrant {
  type: string;
  size: number;
  expires: number;
  signature: string;
}

/**
 * Development without Docker: files in a local folder, uploaded to and served
 * by the API itself (`LocalMediaController`) under `baseUrl`. Upload URLs are
 * signed with an HMAC, like S3's, so the same app code works with both.
 * Production refuses this storage (see config/env.ts).
 */
export class LocalDiskStorage extends ObjectStorage {
  private readonly root: string;

  constructor(
    dir: string,
    private readonly signingSecret: string,
    private readonly baseUrl: string,
  ) {
    super();
    this.root = resolve(dir);
  }

  async presignUpload(
    key: string,
    contentType: string,
    byteSize: number,
    expiresAt: Date,
  ): Promise<PresignedUpload> {
    this.path(key);
    const expires = Math.floor(expiresAt.getTime() / 1000);
    const query = new URLSearchParams({
      type: contentType,
      size: String(byteSize),
      expires: String(expires),
      signature: this.sign(key, contentType, byteSize, expires),
    });
    return { url: `${this.baseUrl}/${key}?${query}`, headers: { 'content-type': contentType } };
  }

  /** True when the grant was signed for this key, hasn't expired, and the upload's type matches. */
  allowsUpload(key: string, grant: LocalUploadGrant, contentType: string, now = Date.now()): boolean {
    if (!LOCAL_KEY.test(key) || grant.expires * 1000 < now || grant.type !== contentType) {
      return false;
    }
    const expected = Buffer.from(this.sign(key, grant.type, grant.size, grant.expires));
    const given = Buffer.from(grant.signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  async size(key: string): Promise<number | null> {
    try {
      return (await stat(this.path(key))).size;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  read(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }

  /** Writes through a temporary file, so a reader never sees half a file. */
  async write(key: string, body: Buffer): Promise<void> {
    const target = this.path(key);
    await mkdir(dirname(target), { recursive: true });
    const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, body);
    await rename(temporary, target);
  }

  async remove(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }

  publicUrl(key: string): string {
    return `${this.baseUrl}/${key}`;
  }

  /** The file for a key. Throws for anything that isn't one of our keys. */
  path(key: string): string {
    if (!LOCAL_KEY.test(key)) throw new Error(`Not a media key: ${key}`);
    return join(this.root, key);
  }

  private sign(key: string, contentType: string, byteSize: number, expires: number): string {
    return createHmac('sha256', this.signingSecret)
      .update(`media-upload:${key}:${contentType}:${byteSize}:${expires}`)
      .digest('base64url');
  }
}

export interface S3Settings {
  bucket: string;
  region: string;
  /** Empty for AWS; the service's address for R2 or MinIO. */
  endpoint: string;
  forcePathStyle: boolean;
  publicBaseUrl: string;
}

/**
 * AWS S3, Cloudflare R2 or MinIO. Credentials come from the standard AWS chain
 * (an IAM role in production; AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY otherwise).
 * The bucket needs CORS allowing PUT from the app's origins, public read on
 * `m/*` only, and a lifecycle rule that deletes `uploads/*` after a day.
 */
export class S3Storage extends ObjectStorage {
  constructor(
    private readonly settings: S3Settings,
    private readonly client: S3Client = createS3Client(settings),
  ) {
    super();
  }

  async presignUpload(
    key: string,
    contentType: string,
    byteSize: number,
    expiresAt: Date,
  ): Promise<PresignedUpload> {
    const command = new PutObjectCommand({
      Bucket: this.settings.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: byteSize,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / 1000)),
      // Signed, so S3 refuses an upload of another type or size.
      signableHeaders: new Set(['content-type', 'content-length']),
    });
    return { url, headers: { 'content-type': contentType } };
  }

  async size(key: string): Promise<number | null> {
    try {
      const head = await this.client.send(
        new HeadObjectCommand({ Bucket: this.settings.bucket, Key: key }),
      );
      return head.ContentLength ?? 0;
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode;
      if (status === 404 || (error as Error).name === 'NotFound') return null;
      throw error;
    }
  }

  async read(key: string): Promise<Buffer> {
    const object = await this.client.send(
      new GetObjectCommand({ Bucket: this.settings.bucket, Key: key }),
    );
    if (!object.Body) throw new Error(`Empty object: ${key}`);
    return Buffer.from(await object.Body.transformToByteArray());
  }

  async write(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.settings.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: PUBLIC_CACHE_CONTROL,
      }),
    );
  }

  async remove(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.settings.bucket, Key: key }));
  }

  publicUrl(key: string): string {
    return `${this.settings.publicBaseUrl.replace(/\/+$/, '')}/${key}`;
  }
}

function createS3Client(settings: S3Settings): S3Client {
  return new S3Client({
    region: settings.region,
    endpoint: settings.endpoint || undefined,
    forcePathStyle: settings.forcePathStyle,
    // Checksums only where S3 requires them: a presigned PUT can't carry the
    // checksum of a body the API never sees, and R2 and MinIO differ here.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}
