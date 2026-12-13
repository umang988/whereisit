import { BadRequestException } from '@nestjs/common';
import type { LocalityDto } from '@whereisit/shared-models';
import { eq } from 'drizzle-orm';
import type { Pool } from 'pg';
import { inject } from 'vitest';
import { validateEnv } from '../config/env';
import type { Database } from '../db/database';
import { users } from '../db/schema';
import { GeoService } from '../geo/geo.service';
import { testMediaService } from '../test/test-media';
import { connectTestDatabase } from '../test/test-database';
import { UsersService } from './users.service';

describe('UsersService (database)', () => {
  let pool: Pool;
  let db: Database;
  let service: UsersService;
  let baner: LocalityDto;

  beforeAll(async () => {
    ({ pool, db } = connectTestDatabase());
    const geo = new GeoService(db);
    const env = validateEnv({ NODE_ENV: 'test', DATABASE_URL: inject('databaseUrl') });
    service = new UsersService(db, env, geo, testMediaService(db));
    [baner] = (await geo.listLocalities('pune')).filter((l) => l.slug === 'baner');
  });

  afterAll(() => pool.end());

  const newUser = () =>
    service.create({ email: null, displayName: null, termsVersion: '2026-12-13' });

  it('saves the profile, with the home city from the locality (AUTH-03)', async () => {
    const user = await newUser();
    const saved = await service.updateProfile(user.id, {
      displayName: 'Asha Rao',
      homeLocalityId: baner.id,
      inCitySince: '2023-07',
      bornHere: false,
    });
    if (!saved) throw new Error('Profile not saved');
    expect(saved.inCitySince).toBe('2023-07-01');
    expect(saved.homeCityId).toBeTruthy();

    const me = await service.toMe(saved);
    expect(me).toMatchObject({
      displayName: 'Asha Rao',
      homeArea: { city: { slug: 'pune', name: 'Pune' }, locality: baner },
      inCitySince: '2023-07',
      bornHere: false,
      phone: null,
    });
  });

  it('clears the home area and time in the city', async () => {
    const user = await newUser();
    await service.updateProfile(user.id, {
      displayName: 'Ravi',
      homeLocalityId: baner.id,
      inCitySince: null,
      bornHere: true,
    });
    const cleared = await service.updateProfile(user.id, {
      displayName: 'Ravi',
      homeLocalityId: null,
      inCitySince: null,
      bornHere: false,
    });
    expect(cleared).toMatchObject({ homeLocalityId: null, homeCityId: null, bornHere: false });
  });

  it('refuses a locality people cannot pick', async () => {
    const user = await newUser();
    const error = await service
      .updateProfile(user.id, {
        displayName: 'Asha',
        homeLocalityId: '0193a000-0000-7000-8000-00000000ffff',
        inCitySince: null,
        bornHere: false,
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      issues: [{ path: 'homeLocalityId', message: 'Choose an area from the list' }],
    });
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row.displayName).toBeNull();
  });

  it('answers undefined for an account that no longer exists', async () => {
    await expect(
      service.updateProfile('0193a000-0000-7000-8000-00000000fffe', {
        displayName: 'Nobody',
        homeLocalityId: null,
        inCitySince: null,
        bornHere: false,
      }),
    ).resolves.toBeUndefined();
  });
});
