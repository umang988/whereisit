import { S3Client } from '@aws-sdk/client-s3';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalDiskStorage, publicKey, S3Storage, uploadKey } from './object-storage';

const ID = '0193a000-0000-7000-8000-0000000000d1';

describe('LocalDiskStorage', () => {
  let dir: string;
  let storage: LocalDiskStorage;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'wi-media-'));
    storage = new LocalDiskStorage(dir, 's'.repeat(40), '/api/media/local');
  });

  afterAll(() => rm(dir, { recursive: true, force: true }));

  function grant(url: string) {
    const query = new URL(url, 'http://localhost').searchParams;
    return {
      type: query.get('type') ?? '',
      size: Number(query.get('size')),
      expires: Number(query.get('expires')),
      signature: query.get('signature') ?? '',
    };
  }

  it('signs upload URLs that allow exactly what was asked for, until they expire', async () => {
    const expiresAt = new Date(Date.now() + 60_000);
    const { url, headers } = await storage.presignUpload(uploadKey(ID), 'image/jpeg', 1234, expiresAt);
    expect(url).toMatch(new RegExp(`^/api/media/local/uploads/${ID}\\?`));
    expect(headers).toEqual({ 'content-type': 'image/jpeg' });

    const signed = grant(url);
    expect(storage.allowsUpload(uploadKey(ID), signed, 'image/jpeg')).toBe(true);
    expect(storage.allowsUpload(uploadKey(ID), signed, 'image/png')).toBe(false);
    expect(storage.allowsUpload(uploadKey(ID), { ...signed, size: 99_999 }, 'image/jpeg')).toBe(false);
    expect(storage.allowsUpload(uploadKey(ID), { ...signed, type: 'image/png' }, 'image/png')).toBe(
      false,
    );
    expect(storage.allowsUpload(uploadKey(`${ID.slice(0, -1)}2`), signed, 'image/jpeg')).toBe(false);
    expect(storage.allowsUpload(uploadKey(ID), signed, 'image/jpeg', expiresAt.getTime() + 1000)).toBe(
      false,
    );
  });

  it('stores, measures, reads and removes files', async () => {
    const key = publicKey(ID);
    expect(await storage.size(key)).toBeNull();
    await storage.write(key, Buffer.from('webp bytes'));
    expect(await storage.size(key)).toBe(10);
    expect((await storage.read(key)).toString()).toBe('webp bytes');
    expect(storage.publicUrl(key)).toBe(`/api/media/local/m/${ID}.webp`);
    await storage.remove(key);
    await storage.remove(key);
    expect(await storage.size(key)).toBeNull();
  });

  it.each(['../secrets', 'uploads/../../x', `m/${ID}.png`, `other/${ID}`, ''])(
    'refuses the key %j',
    async (key) => {
      expect(() => storage.path(key)).toThrow('Not a media key');
      await expect(storage.presignUpload(key, 'image/jpeg', 1, new Date())).rejects.toThrow();
    },
  );
});

describe('S3Storage', () => {
  const storage = new S3Storage(
    {
      bucket: 'media',
      region: 'ap-south-1',
      endpoint: '',
      forcePathStyle: false,
      publicBaseUrl: 'https://media.whereisit.example/',
    },
    new S3Client({
      region: 'ap-south-1',
      credentials: { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secret' },
      requestChecksumCalculation: 'WHEN_REQUIRED',
    }),
  );

  it('signs the type and size into the upload URL, so S3 refuses anything else', async () => {
    const { url, headers } = await storage.presignUpload(
      uploadKey(ID),
      'image/jpeg',
      1234,
      new Date(Date.now() + 600_000),
    );
    const parsed = new URL(url);
    expect(parsed.host).toBe('media.s3.ap-south-1.amazonaws.com');
    expect(parsed.pathname).toBe(`/uploads/${ID}`);
    expect(parsed.searchParams.get('X-Amz-SignedHeaders')?.split(';')).toEqual(
      expect.arrayContaining(['content-length', 'content-type', 'host']),
    );
    expect(Number(parsed.searchParams.get('X-Amz-Expires'))).toBeGreaterThan(590);
    expect([...parsed.searchParams.keys()].some((key) => /checksum/i.test(key))).toBe(false);
    expect(headers).toEqual({ 'content-type': 'image/jpeg' });
  });

  it('builds public URLs under the configured address', () => {
    expect(storage.publicUrl(publicKey(ID))).toBe(`https://media.whereisit.example/m/${ID}.webp`);
  });
});
