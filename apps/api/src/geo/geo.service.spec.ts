import { NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { DEV_LOCALITIES } from '../db/seed/dev-city';

function seededLocality(slug: string) {
  const locality = DEV_LOCALITIES.find((l) => l.slug === slug);
  if (!locality) throw new Error(`No seeded locality ${slug}`);
  return locality;
}
import { connectTestDatabase } from '../test/test-database';
import { GeoService } from './geo.service';

describe('GeoService (database)', () => {
  let pool: Pool;
  let geo: GeoService;

  beforeAll(() => {
    const connection = connectTestDatabase();
    pool = connection.pool;
    geo = new GeoService(connection.db);
  });

  afterAll(() => pool.end());

  it('lists launched cities with their centre', async () => {
    const cities = await geo.listLaunchedCities();
    expect(cities).toHaveLength(1);
    expect(cities[0]).toMatchObject({ slug: 'pune', name: 'Pune', state: 'Maharashtra' });
    expect(cities[0].centroid.lat).toBeCloseTo(18.5204, 4);
    expect(cities[0].centroid.lng).toBeCloseTo(73.8567, 4);
  });

  it('lists active localities of a city in name order', async () => {
    const localities = await geo.listLocalities('pune');
    expect(localities.map((l) => l.slug)).toEqual(
      [...DEV_LOCALITIES].sort((a, b) => a.name.localeCompare(b.name)).map((l) => l.slug),
    );
    expect(localities.every((l) => l.citySlug === 'pune')).toBe(true);
  });

  it('answers not found for a city we are not in', async () => {
    await expect(geo.listLocalities('atlantis')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('resolves a point inside a locality', async () => {
    const baner = seededLocality('baner');
    await expect(geo.resolveLocality({ lat: baner.lat, lng: baner.lng })).resolves.toMatchObject({
      slug: 'baner',
      citySlug: 'pune',
    });
  });

  it('picks the locality with the nearest centre where boundaries overlap', async () => {
    // Aundh (73.8075) and Baner (73.7868) overlap between them; this point is nearer Aundh.
    const resolved = await geo.resolveLocality({ lat: 18.5585, lng: 73.8015 });
    expect(resolved?.slug).toBe('aundh');
  });

  it('returns null outside every locality', async () => {
    await expect(geo.resolveLocality({ lat: 19.076, lng: 72.8777 })).resolves.toBeNull();
  });
});
