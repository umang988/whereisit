import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RateLimiter } from '../common/rate-limit';
import type { Database } from '../db/database';
import { MediaService } from '../media/media.service';
import { LocalDiskStorage } from '../media/object-storage';

/**
 * Local storage in a fresh temporary folder, as the API serves it in
 * development. Under a dot folder, like the real `.data/media`.
 */
export function testMediaStorage(): LocalDiskStorage {
  const dir = join(mkdtempSync(join(tmpdir(), 'wi-media-test-')), '.data', 'media');
  mkdirSync(dir, { recursive: true });
  return new LocalDiskStorage(dir, 'test-media-signing-secret-of-32-chars!', '/api/media/local');
}

export function testMediaService(db: Database, storage = testMediaStorage()): MediaService {
  return new MediaService(db, storage, new RateLimiter());
}
