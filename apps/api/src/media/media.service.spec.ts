import { HttpException, NotFoundException } from '@nestjs/common';
import type { MediaPurpose } from '@whereisit/shared-models';
import { eq } from 'drizzle-orm';
import type { Pool } from 'pg';
import sharp from 'sharp';
import { TooManyRequestsException } from '../common/rate-limit';
import type { Database } from '../db/database';
import { media, users } from '../db/schema';
import { testMediaService, testMediaStorage } from '../test/test-media';
import { connectTestDatabase } from '../test/test-database';
import { MEDIA_LIMITS, MediaService } from './media.service';
import { type LocalDiskStorage, publicKey, uploadKey } from './object-storage';

/** A JPEG carrying a camera name in its EXIF. */
function photo(): Promise<Buffer> {
  return sharp({ create: { width: 800, height: 600, channels: 3, background: '#c84' } })
    .jpeg()
    .withExifMerge({ IFD0: { Make: 'TestPhone' } })
    .toBuffer();
}

function errorCode(error: unknown): string | undefined {
  const body = error instanceof HttpException ? error.getResponse() : undefined;
  return typeof body === 'object' && body !== null && 'code' in body ? String(body.code) : undefined;
}

describe('MediaService (database)', () => {
  let pool: Pool;
  let db: Database;
  let storage: LocalDiskStorage;
  let service: MediaService;

  beforeAll(() => {
    ({ pool, db } = connectTestDatabase());
    storage = testMediaStorage();
    service = testMediaService(db, storage);
  });

  afterAll(() => pool.end());

  const newUser = async () =>
    (await db.insert(users).values({ termsVersion: '2026-12-13' }).returning())[0];

  /** Asks for an upload and puts the file where the app's PUT would. */
  async function upload(ownerId: string, bytes?: Buffer, purpose: MediaPurpose = 'request_photo') {
    const file = bytes ?? (await photo());
    const ticket = await service.createUpload(ownerId, {
      purpose,
      contentType: 'image/jpeg',
      byteSize: file.length,
    });
    await storage.write(uploadKey(ticket.mediaId), file);
    return ticket;
  }

  it('publishes an upload as a clean WebP and drops the raw file; completing again is harmless', async () => {
    const owner = await newUser();
    const ticket = await upload(owner.id);
    expect(ticket.url).toMatch(new RegExp(`^/api/media/local/uploads/${ticket.mediaId}\\?`));
    expect(Date.parse(ticket.expiresAt) - Date.now()).toBeGreaterThan(9 * 60_000);

    const ready = await service.complete(owner.id, ticket.mediaId);
    expect(ready).toEqual({
      id: ticket.mediaId,
      url: `/api/media/local/m/${ticket.mediaId}.webp`,
      width: 800,
      height: 600,
    });
    expect(await storage.size(uploadKey(ticket.mediaId))).toBeNull();
    const published = await sharp(await storage.read(publicKey(ticket.mediaId))).metadata();
    expect(published.format).toBe('webp');
    expect(published.exif).toBeUndefined();

    await expect(service.complete(owner.id, ticket.mediaId)).resolves.toEqual(ready);
  });

  it('says the upload is missing until the file arrives', async () => {
    const owner = await newUser();
    const ticket = await service.createUpload(owner.id, {
      purpose: 'request_photo',
      contentType: 'image/png',
      byteSize: 100,
    });
    const error = await service.complete(owner.id, ticket.mediaId).catch((e: unknown) => e);
    expect(errorCode(error)).toBe('upload_missing');
    expect((error as HttpException).getStatus()).toBe(409);
  });

  it('rejects a file that is not an image, and deletes it', async () => {
    const owner = await newUser();
    const ticket = await upload(owner.id, Buffer.from('MZ this is a program, not a photo'));
    const error = await service.complete(owner.id, ticket.mediaId).catch((e: unknown) => e);
    expect(errorCode(error)).toBe('not_an_image');
    expect(await storage.size(uploadKey(ticket.mediaId))).toBeNull();
    const [row] = await db.select().from(media).where(eq(media.id, ticket.mediaId));
    expect(row.status).toBe('rejected');
    expect(errorCode(await service.complete(owner.id, ticket.mediaId).catch((e) => e))).toBe(
      'not_an_image',
    );
  });

  it("doesn't let anyone else complete an upload", async () => {
    const [owner, stranger] = [await newUser(), await newUser()];
    const ticket = await upload(owner.id);
    await expect(service.complete(stranger.id, ticket.mediaId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('attaches a ready image once, only for its owner and purpose', async () => {
    const [owner, stranger] = [await newUser(), await newUser()];
    const pending = await upload(owner.id);
    expect(await service.attach(pending.mediaId, owner.id, 'request_photo')).toBeNull();

    await service.complete(owner.id, pending.mediaId);
    expect(await service.attach(pending.mediaId, stranger.id, 'request_photo')).toBeNull();
    expect(await service.attach(pending.mediaId, owner.id, 'avatar')).toBeNull();
    expect(await service.attach(pending.mediaId, owner.id, 'request_photo')).toMatchObject({
      id: pending.mediaId,
      attachedAt: expect.any(Date),
    });
    expect(await service.attach(pending.mediaId, owner.id, 'request_photo')).toBeNull();
  });

  it('crops profile photos square', async () => {
    const owner = await newUser();
    const ticket = await upload(owner.id, undefined, 'avatar');
    expect(await service.complete(owner.id, ticket.mediaId)).toMatchObject({ width: 512, height: 512 });
  });

  it('discards an image: its public file goes and it is no longer listed', async () => {
    const owner = await newUser();
    const ticket = await upload(owner.id);
    await service.complete(owner.id, ticket.mediaId);
    expect((await service.findReady([ticket.mediaId])).size).toBe(1);

    await service.discard(ticket.mediaId);
    expect(await storage.size(publicKey(ticket.mediaId))).toBeNull();
    expect((await service.findReady([ticket.mediaId])).size).toBe(0);
  });

  it('limits uploads per person', async () => {
    const owner = await newUser();
    const ask = () =>
      service.createUpload(owner.id, { purpose: 'avatar', contentType: 'image/jpeg', byteSize: 10 });
    for (let i = 0; i < MEDIA_LIMITS.uploads.limit; i++) await ask();
    await expect(ask()).rejects.toBeInstanceOf(TooManyRequestsException);
  });
});
