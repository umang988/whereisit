import { count } from 'drizzle-orm';
import type { Pool } from 'pg';
import type { Database } from '../db/database';
import { categories, localities } from '../db/schema';
import { CATEGORIES } from '../db/seed/categories';
import { seedDevData } from '../db/seed/seed';
import { connectTestDatabase } from '../test/test-database';
import { CatalogService } from './catalog.service';

describe('CatalogService (database)', () => {
  let pool: Pool;
  let db: Database;
  let catalog: CatalogService;

  beforeAll(() => {
    const connection = connectTestDatabase();
    pool = connection.pool;
    db = connection.db;
    catalog = new CatalogService(db);
  });

  afterAll(() => pool.end());

  it('lists active categories in display order with synonyms', async () => {
    const list = await catalog.listActiveCategories();
    expect(list.map((c) => c.slug)).toEqual(CATEGORIES.map((c) => c.slug));
    const tailoring = list.find((c) => c.slug === 'tailoring');
    expect(tailoring).toMatchObject({ name: 'Tailoring and alterations', parentSlug: null });
    expect(tailoring?.synonyms).toContain('darzi');
  });

  it('can run the development seed again without duplicating anything', async () => {
    await seedDevData(db);
    const [{ value: categoryCount }] = await db.select({ value: count() }).from(categories);
    const [{ value: localityCount }] = await db.select({ value: count() }).from(localities);
    expect(categoryCount).toBe(CATEGORIES.length);
    expect(localityCount).toBe(10);
  });
});
