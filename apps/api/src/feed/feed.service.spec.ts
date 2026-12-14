import { BadRequestException } from '@nestjs/common';
import type { CategoryDto, FeedItemDto, LocalityDto, Urgency } from '@whereisit/shared-models';
import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { inject } from 'vitest';
import { CatalogService } from '../catalog/catalog.service';
import { validateEnv } from '../config/env';
import type { Database } from '../db/database';
import { requests } from '../db/schema';
import { GeoService } from '../geo/geo.service';
import { RequestsService } from '../requests/requests.service';
import { testMediaService } from '../test/test-media';
import { connectTestDatabase } from '../test/test-database';
import { UsersService } from '../users/users.service';
import { type FeedQuery, FeedService } from './feed.module';

describe('FeedService (database)', () => {
  let pool: Pool;
  let db: Database;
  let usersService: UsersService;
  let requestsService: RequestsService;
  let feed: FeedService;
  let localities: Record<'baner' | 'aundh' | 'hinjewadi' | 'kharadi', LocalityDto>;
  let tailoring: CategoryDto;
  let laundry: CategoryDto;

  beforeAll(async () => {
    ({ pool, db } = connectTestDatabase());
    const env = validateEnv({ NODE_ENV: 'test', DATABASE_URL: inject('databaseUrl') });
    const geo = new GeoService(db);
    const catalog = new CatalogService(db);
    const media = testMediaService(db);
    usersService = new UsersService(db, env, geo, media);
    requestsService = new RequestsService(db, usersService, geo, catalog, media);
    feed = new FeedService(geo, requestsService);
    const all = await geo.listLocalities('pune');
    const find = (slug: string) => all.find((l) => l.slug === slug) as LocalityDto;
    localities = {
      baner: find('baner'),
      aundh: find('aundh'),
      hinjewadi: find('hinjewadi'),
      kharadi: find('kharadi'),
    };
    const categories = await catalog.listActiveCategories();
    tailoring = categories.find((c) => c.slug === 'tailoring') as CategoryDto;
    laundry = categories.find((c) => c.slug === 'laundry') as CategoryDto;
  });

  afterAll(() => pool.end());

  interface Posted {
    title: string;
    locality?: LocalityDto;
    categoryId?: string | null;
    urgency?: Urgency;
  }

  /** Posts a request from a fresh asker (5 an hour each). */
  async function post({ title, locality = localities.baner, categoryId = tailoring.id, urgency = 'this_week' }: Posted) {
    const asker = await usersService.create({ email: null, displayName: 'Neha', termsVersion: '2026-12-13' });
    const { request } = await requestsService.create(asker.id, {
      clientRef: randomUUID(),
      title,
      body: null,
      categoryId,
      localityId: locality.id,
      urgency,
      budgetInr: null,
      photoId: null,
    });
    return request;
  }

  /** Every page of the feed. Other tests' requests are in the same database: callers pick out their own. */
  async function everything(query: Partial<FeedQuery> = {}): Promise<FeedItemDto[]> {
    const items: FeedItemDto[] = [];
    let cursor: string | undefined;
    do {
      const page = await feed.list({ localityId: localities.baner.id, radiusKm: 5, limit: 3, ...query, cursor });
      items.push(...page.items);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return items;
  }

  const answer = (id: string) =>
    db
      .update(requests)
      .set({ suggestionsCount: 1, status: 'answered' })
      .where(eq(requests.id, id));

  it('lists unanswered requests first, then newest first, across pages (FEED-01)', async () => {
    const a = await post({ title: 'Feed order: oldest, answered' });
    const b = await post({ title: 'Feed order: middle, unanswered' });
    const c = await post({ title: 'Feed order: newest, answered' });
    const d = await post({ title: 'Feed order: newest, unanswered' });
    await answer(a.id);
    await answer(c.id);

    const items = await everything();
    const mine = items.filter((item) => [a.id, b.id, c.id, d.id].includes(item.id));
    expect(mine.map((item) => item.title)).toEqual([
      'Feed order: newest, unanswered',
      'Feed order: middle, unanswered',
      'Feed order: newest, answered',
      'Feed order: oldest, answered',
    ]);
    expect(mine.map((item) => item.suggestionsCount)).toEqual([0, 0, 1, 1]);
    // Every request once, whatever the page boundaries.
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
    // Unanswered before answered throughout.
    const firstAnswered = items.findIndex((item) => item.suggestionsCount > 0);
    expect(items.slice(firstAnswered).every((item) => item.suggestionsCount > 0)).toBe(true);
  });

  it('reaches as far as the radius, with distances between area centres', async () => {
    const aundh = await post({ title: 'Radius: in Aundh', locality: localities.aundh });
    const hinjewadi = await post({ title: 'Radius: in Hinjewadi', locality: localities.hinjewadi });
    const kharadi = await post({ title: 'Radius: in Kharadi', locality: localities.kharadi });

    const near = await everything({ radiusKm: 5 });
    const ids = near.map((item) => item.id);
    expect(ids).toContain(aundh.id);
    expect(ids).not.toContain(hinjewadi.id);
    expect(ids).not.toContain(kharadi.id);
    // Aundh's centre is about 2.2 km from Baner's, rounded to 100 m.
    expect(near.find((item) => item.id === aundh.id)?.distanceMeters).toBe(2_200);

    const wider = (await everything({ radiusKm: 15 })).map((item) => item.id);
    expect(wider).toContain(hinjewadi.id);
    // Kharadi is across the city, about 15.8 km away.
    expect(wider).not.toContain(kharadi.id);
  });

  it('keeps to the categories someone knows, plus requests without a category', async () => {
    const tailor = await post({ title: 'Categories: a tailor' });
    const ironing = await post({ title: 'Categories: ironing', categoryId: laundry.id });
    const unsure = await post({ title: 'Categories: not sure', categoryId: null });
    const ids = (await everything({ categoryIds: [tailoring.id] })).map((item) => item.id);
    expect(ids).toContain(tailor.id);
    expect(ids).toContain(unsure.id);
    expect(ids).not.toContain(ironing.id);
  });

  it('leaves out requests that are closed or past their urgency window', async () => {
    const closed = await post({ title: 'Window: closed' });
    await db.update(requests).set({ status: 'closed' }).where(eq(requests.id, closed.id));
    const stale = await post({ title: 'Window: needed today, 3 days ago', urgency: 'today' });
    const recent = await post({ title: 'Window: needed today, yesterday', urgency: 'today' });
    const patient = await post({ title: 'Window: any time, 20 days ago', urgency: 'whenever' });
    const backdate = (id: string, days: number) =>
      db
        .update(requests)
        .set({ createdAt: sql`now() - make_interval(days => ${days}::int)` })
        .where(eq(requests.id, id));
    await backdate(stale.id, 3);
    await backdate(recent.id, 1);
    await backdate(patient.id, 20);

    const ids = (await everything()).map((item) => item.id);
    expect(ids).not.toContain(closed.id);
    expect(ids).not.toContain(stale.id);
    expect(ids).toContain(recent.id);
    expect(ids).toContain(patient.id);
  });

  it('refuses an area that does not exist', async () => {
    await expect(feed.list({ localityId: randomUUID(), radiusKm: 5, limit: 20 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
