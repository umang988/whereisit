import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';
import type { CategoryDto, LocalityDto, ValidationErrorDto } from '@whereisit/shared-models';
import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import sharp from 'sharp';
import { inject } from 'vitest';
import { CatalogService } from '../catalog/catalog.service';
import { TooManyRequestsException } from '../common/rate-limit';
import { validateEnv } from '../config/env';
import type { Database } from '../db/database';
import { requests, users } from '../db/schema';
import { GeoService } from '../geo/geo.service';
import type { MediaService } from '../media/media.service';
import { type LocalDiskStorage, uploadKey } from '../media/object-storage';
import { testMediaService, testMediaStorage } from '../test/test-media';
import { connectTestDatabase } from '../test/test-database';
import { UsersService } from '../users/users.service';
import { type NewRequest, REQUESTS_PER_HOUR, RequestsService } from './requests.service';

function body(error: unknown): ValidationErrorDto & { code?: string } {
  return (error as HttpException).getResponse() as ValidationErrorDto & { code?: string };
}

describe('RequestsService (database)', () => {
  let pool: Pool;
  let db: Database;
  let storage: LocalDiskStorage;
  let mediaService: MediaService;
  let usersService: UsersService;
  let service: RequestsService;
  let baner: LocalityDto;
  let kharadi: LocalityDto;
  let tailoring: CategoryDto;
  let laundry: CategoryDto;

  beforeAll(async () => {
    ({ pool, db } = connectTestDatabase());
    const env = validateEnv({ NODE_ENV: 'test', DATABASE_URL: inject('databaseUrl') });
    const geo = new GeoService(db);
    const catalog = new CatalogService(db);
    storage = testMediaStorage();
    mediaService = testMediaService(db, storage);
    usersService = new UsersService(db, env, geo, mediaService);
    service = new RequestsService(db, usersService, geo, catalog, mediaService);
    const localities = await geo.listLocalities('pune');
    [baner, kharadi] = ['baner', 'kharadi'].map((slug) => {
      const found = localities.find((l) => l.slug === slug);
      if (!found) throw new Error(`Seed has no ${slug}`);
      return found;
    });
    const categories = await catalog.listActiveCategories();
    [tailoring, laundry] = ['tailoring', 'laundry'].map((slug) => {
      const found = categories.find((c) => c.slug === slug);
      if (!found) throw new Error(`Seed has no ${slug}`);
      return found;
    });
  });

  afterAll(() => pool.end());

  async function newAuthor(displayName: string | null = 'Neha Joshi') {
    const user = await usersService.create({ email: null, displayName, termsVersion: '2026-12-13' });
    await usersService.updateProfile(user.id, {
      displayName: displayName ?? 'unused',
      homeLocalityId: baner.id,
      inCitySince: '2026-10',
      bornHere: false,
    });
    if (!displayName) await db.update(users).set({ displayName: null }).where(eq(users.id, user.id));
    return user;
  }

  const draft = (change: Partial<NewRequest> = {}): NewRequest => ({
    clientRef: randomUUID(),
    title: 'Tailor who can alter a blazer by Friday',
    body: null,
    localityId: baner.id,
    urgency: 'this_week',
    budgetInr: null,
    photoId: null,
    ...change,
  });

  async function readyPhoto(ownerId: string, purpose: 'request_photo' | 'avatar' = 'request_photo') {
    const file = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#09f' } })
      .jpeg()
      .toBuffer();
    const ticket = await mediaService.createUpload(ownerId, {
      purpose,
      contentType: 'image/jpeg',
      byteSize: file.length,
    });
    await storage.write(uploadKey(ticket.mediaId), file);
    return mediaService.complete(ownerId, ticket.mediaId);
  }

  it('posts a request in a locality, suggesting the category from the text (ASK-01)', async () => {
    const author = await newAuthor();
    const { request, created } = await service.create(author.id, draft({ budgetInr: 800 }));
    expect(created).toBe(true);
    expect(request).toEqual({
      id: expect.any(String),
      title: 'Tailor who can alter a blazer by Friday',
      body: null,
      category: { id: tailoring.id, slug: 'tailoring', name: tailoring.name },
      area: { city: expect.objectContaining({ slug: 'pune', name: 'Pune' }), locality: baner },
      urgency: 'this_week',
      budgetInr: 800,
      photo: null,
      status: 'open',
      author: {
        id: author.id,
        displayName: 'Neha Joshi',
        photoUrl: null,
        homeCity: 'Pune',
        inCitySince: '2026-10',
        bornHere: false,
      },
      suggestionsCount: 0,
      createdAt: expect.any(String),
    });

    // Stored at the locality's centre, never anyone's own position.
    const [row] = await db.select().from(requests).where(eq(requests.id, request.id));
    expect(row.location).toEqual(baner.centroid);
    expect(row.flags).toEqual([]);
  });

  it("keeps the person's own category, or none", async () => {
    const author = await newAuthor();
    const chosen = await service.create(author.id, draft({ categoryId: laundry.id }));
    expect(chosen.request.category?.slug).toBe('laundry');
    const none = await service.create(author.id, draft({ categoryId: null }));
    expect(none.request.category).toBeNull();
    const nothingToSuggest = await service.create(author.id, draft({ title: 'Who can fix an old telescope?' }));
    expect(nothingToSuggest.request.category).toBeNull();
  });

  it('answers a repeated post from the same draft with the first request, counting it once', async () => {
    const author = await newAuthor();
    const once = draft();
    const first = await service.create(author.id, once);
    const again = await service.create(author.id, { ...once, title: 'Edited after a lost answer' });
    expect(again).toEqual({ request: first.request, created: false });
    const rows = await db.select().from(requests).where(eq(requests.authorId, author.id));
    expect(rows).toHaveLength(1);
  });

  it('needs a name first, since people see it with the request', async () => {
    const author = await newAuthor(null);
    const error = await service.create(author.id, draft()).catch((e: unknown) => e);
    expect((error as HttpException).getStatus()).toBe(400);
    expect(body(error).code).toBe('name_required');
  });

  it('refuses profanity, saying where, and posts nothing (ASK-04)', async () => {
    const author = await newAuthor();
    const error = await service
      .create(author.id, draft({ body: 'The last tailor was a total bastard' }))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect(body(error)).toMatchObject({
      code: 'content_not_allowed',
      issues: [{ path: 'body', message: 'Remove the offensive words' }],
    });
    expect(await db.select().from(requests).where(eq(requests.authorId, author.id))).toEqual([]);
  });

  it('posts contact details and links, flagged for moderators (ASK-04)', async () => {
    const author = await newAuthor();
    const { request } = await service.create(
      author.id,
      draft({ body: 'WhatsApp me on 98765 43210 or see lakshmitailors.in' }),
    );
    const [row] = await db.select().from(requests).where(eq(requests.id, request.id));
    expect(row.flags).toEqual(['phone_number', 'link']);
    expect(request).not.toHaveProperty('flags');
  });

  it('refuses an area or a category people cannot choose', async () => {
    const author = await newAuthor();
    const unknown = '0193a000-0000-7000-8000-00000000ffff';
    const error = await service
      .create(author.id, draft({ localityId: unknown, categoryId: unknown }))
      .catch((e: unknown) => e);
    expect(body(error).issues.map((issue) => issue.path)).toEqual(['localityId', 'categoryId']);
  });

  it(`allows ${REQUESTS_PER_HOUR} requests an hour, then says when the next can go (ASK-04)`, async () => {
    const author = await newAuthor();
    for (let i = 0; i < REQUESTS_PER_HOUR; i++) await service.create(author.id, draft());

    const error = await service.create(author.id, draft()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TooManyRequestsException);
    const wait = (error as TooManyRequestsException).retryAfterSeconds;
    expect(wait).toBeGreaterThan(3500);
    expect(wait).toBeLessThanOrEqual(3600);

    // An hour later, the oldest no longer counts.
    await db
      .update(requests)
      .set({ createdAt: sql`${requests.createdAt} - interval '61 minutes'` })
      .where(eq(requests.authorId, author.id));
    await expect(service.create(author.id, draft())).resolves.toMatchObject({ created: true });
  });

  it('attaches a photo once, and only the author’s own completed request photo', async () => {
    const [author, other] = [await newAuthor(), await newAuthor('Ravi')];
    const photo = await readyPhoto(author.id);
    const { request } = await service.create(author.id, draft({ photoId: photo.id }));
    expect(request.photo).toEqual(photo);

    const reuse = await service.create(author.id, draft({ photoId: photo.id })).catch((e) => e);
    expect(body(reuse).issues).toEqual([{ path: 'photoId', message: 'Add the photo again' }]);
    const theirs = await readyPhoto(other.id);
    const stolen = await service.create(author.id, draft({ photoId: theirs.id })).catch((e) => e);
    expect(body(stolen).issues[0].path).toBe('photoId');
    const avatar = await readyPhoto(author.id, 'avatar');
    const wrongKind = await service.create(author.id, draft({ photoId: avatar.id })).catch((e) => e);
    expect(body(wrongKind).issues[0].path).toBe('photoId');
  });

  it("shows the author's profile photo once they have one", async () => {
    const author = await newAuthor();
    const avatar = await readyPhoto(author.id, 'avatar');
    await usersService.setPhoto(author.id, avatar.id);
    const { request } = await service.create(author.id, draft());
    expect(request.author.photoUrl).toBe(avatar.url);
  });

  it('lists a locality newest first, page by page, leaving out other areas and removed requests', async () => {
    const author = await newAuthor();
    const posted = [];
    for (const title of ['First request in Kharadi', 'Second request in Kharadi', 'Third request in Kharadi']) {
      posted.push((await service.create(author.id, draft({ title, localityId: kharadi.id }))).request);
    }
    await service.create(author.id, draft({ title: 'Somewhere else entirely' }));
    const removed = (await service.create(author.id, draft({ title: 'Removed by a moderator', localityId: kharadi.id })))
      .request;
    await db.update(requests).set({ status: 'removed' }).where(eq(requests.id, removed.id));

    const first = await service.listForLocality(kharadi.id, { limit: 2 });
    expect(first.items.map((r) => r.title)).toEqual(['Third request in Kharadi', 'Second request in Kharadi']);
    expect(first.nextCursor).toBe(posted[1].id);
    const second = await service.listForLocality(kharadi.id, { cursor: first.nextCursor ?? '', limit: 2 });
    expect(second.items.map((r) => r.title)).toContain('First request in Kharadi');
    expect(second.items.some((r) => r.id === removed.id)).toBe(false);
  });

  it('reads one request, but not a removed or unknown one', async () => {
    const author = await newAuthor();
    const { request } = await service.create(author.id, draft());
    await expect(service.get(request.id)).resolves.toEqual(request);
    await db.update(requests).set({ status: 'removed' }).where(eq(requests.id, request.id));
    await expect(service.get(request.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.get(randomUUID())).rejects.toBeInstanceOf(NotFoundException);
  });
});
