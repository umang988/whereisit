import { HttpException, NotFoundException } from '@nestjs/common';
import type {
  CategoryDto,
  LatLng,
  LocalityDto,
  PossibleDuplicateErrorDto,
  ValidationErrorDto,
} from '@whereisit/shared-models';
import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import sharp from 'sharp';
import { inject } from 'vitest';
import { CatalogService } from '../catalog/catalog.service';
import { TooManyRequestsException } from '../common/rate-limit';
import { validateEnv } from '../config/env';
import type { Database } from '../db/database';
import { categories, places } from '../db/schema';
import { GeoService } from '../geo/geo.service';
import type { MediaService } from '../media/media.service';
import { type LocalDiskStorage, uploadKey } from '../media/object-storage';
import { testMediaService, testMediaStorage } from '../test/test-media';
import { connectTestDatabase } from '../test/test-database';
import { UsersService } from '../users/users.service';
import { type NewPlace, PLACE_LIMITS, PlacesService } from './places.service';

/** A 400 with `issues`, or a 409 with `candidates`. */
type ErrorBody = Omit<ValidationErrorDto, 'statusCode'> &
  Omit<PossibleDuplicateErrorDto, 'statusCode' | 'code'> & { statusCode: number; code?: string };

function body(error: unknown): ErrorBody {
  return (error as HttpException).getResponse() as ErrorBody;
}

/** A point `east` and `north` metres from `from`. Close enough to flat at these distances. */
function near(from: LatLng, east: number, north = 0): LatLng {
  const metresPerDegree = 111_320;
  return {
    lat: from.lat + north / metresPerDegree,
    lng: from.lng + east / (metresPerDegree * Math.cos((from.lat * Math.PI) / 180)),
  };
}

describe('PlacesService (database)', () => {
  let pool: Pool;
  let db: Database;
  let storage: LocalDiskStorage;
  let mediaService: MediaService;
  let usersService: UsersService;
  let service: PlacesService;
  let baner: LocalityDto;
  let hadapsar: LocalityDto;
  let tailoring: CategoryDto;
  let grocery: CategoryDto;

  beforeAll(async () => {
    ({ pool, db } = connectTestDatabase());
    const env = validateEnv({ NODE_ENV: 'test', DATABASE_URL: inject('databaseUrl') });
    const geo = new GeoService(db);
    const catalog = new CatalogService(db);
    storage = testMediaStorage();
    mediaService = testMediaService(db, storage);
    usersService = new UsersService(db, env, geo, mediaService);
    service = new PlacesService(db, env, geo, catalog, mediaService);
    const localities = await geo.listLocalities('pune');
    [baner, hadapsar] = ['baner', 'hadapsar'].map((slug) => {
      const found = localities.find((l) => l.slug === slug);
      if (!found) throw new Error(`Seed has no ${slug}`);
      return found;
    });
    const all = await catalog.listActiveCategories();
    [tailoring, grocery] = ['tailoring', 'groceries-shops'].map((slug) => {
      const found = all.find((c) => c.slug === slug);
      if (!found) throw new Error(`Seed has no ${slug}`);
      return found;
    });
  });

  afterAll(() => pool.end());

  async function newPerson() {
    return usersService.create({ email: null, displayName: 'Arjun', termsVersion: '2026-12-13' });
  }

  /** Each test works around its own spot, so the duplicate check doesn't reach across tests. */
  const spot = (east: number, north: number) => near(baner.centroid, east, north);

  const form = (change: Partial<NewPlace> = {}): NewPlace => ({
    clientRef: randomUUID(),
    name: 'Lakshmi Tailors',
    categoryId: tailoring.id,
    location: spot(0, 0),
    addressText: null,
    phone: null,
    hours: null,
    photoId: null,
    notDuplicateOf: [],
    ...change,
  });

  async function readyPhoto(ownerId: string, purpose: 'place_photo' | 'request_photo' = 'place_photo') {
    const file = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#f90' } })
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

  it('adds a place in the locality its pin is in, with its details (PLACE-01)', async () => {
    const person = await newPerson();
    const pin = spot(-600, -600);
    const { place, created } = await service.create(
      person.id,
      form({
        name: 'Lakshmi Tailors',
        location: pin,
        addressText: 'Shop 4, opposite the bus stop',
        phone: '+919876543210',
        hours: { opens: '10:00', closes: '20:30', closedDays: ['sun'] },
      }),
    );
    expect(created).toBe(true);
    expect(place).toEqual({
      id: expect.any(String),
      name: 'Lakshmi Tailors',
      category: { id: tailoring.id, slug: 'tailoring', name: tailoring.name },
      area: { city: expect.objectContaining({ slug: 'pune' }), locality: baner },
      location: { lat: expect.closeTo(pin.lat, 6), lng: expect.closeTo(pin.lng, 6) },
      addressText: 'Shop 4, opposite the bus stop',
      phone: '+919876543210',
      hours: { opens: '10:00', closes: '20:30', closedDays: ['sun'] },
      photo: null,
      status: 'active',
      mergedIntoId: null,
      confirmationsCount: 0,
      lastConfirmedAt: null,
      checkedAt: expect.any(String),
      createdAt: expect.any(String),
    });
    expect(await service.get(place.id)).toEqual(place);
  });

  it('keeps the phone number encrypted at rest', async () => {
    const person = await newPerson();
    const { place } = await service.create(
      person.id,
      form({ name: 'Sharma Kirana', categoryId: grocery.id, location: spot(-600, 0), phone: '+912025678901' }),
    );
    const [row] = await db.select().from(places).where(eq(places.id, place.id));
    expect(row.phoneEnc).toMatch(/^v1\./);
    expect(row.phoneEnc).not.toContain('2025678901');
    expect(row.createdBy).toBe(person.id);
  });

  it('answers a repeated form with the place already added', async () => {
    const person = await newPerson();
    const sent = form({ name: 'Joshi Wadewale', location: spot(-600, 600) });
    const first = await service.create(person.id, sent);
    const repeat = await service.create(person.id, sent);
    expect(repeat).toEqual({ place: first.place, created: false });
  });

  describe('duplicates (PLACE-03)', () => {
    const base = () => spot(0, -600);

    it('offers a place with a similar name within 100 m before adding another', async () => {
      const first = await service.create((await newPerson()).id, form({ name: 'Lakshmi Tailors', location: base() }));

      const someoneElse = await newPerson();
      const refused = await service
        .create(someoneElse.id, form({ name: 'Laxmi Tailors', location: near(base(), 60) }))
        .catch((error: unknown) => error);
      expect(refused).toBeInstanceOf(HttpException);
      expect((refused as HttpException).getStatus()).toBe(409);
      expect(body(refused)).toMatchObject({
        code: 'possible_duplicate',
        candidates: [
          {
            id: first.place.id,
            name: 'Lakshmi Tailors',
            category: { slug: 'tailoring' },
            localityName: 'Baner',
            confirmationsCount: 0,
            distanceMeters: 60,
          },
        ],
      });

      // "No, it's different": the person said so, and the place is added.
      const { place, created } = await service.create(
        someoneElse.id,
        form({ name: 'Laxmi Tailors', location: near(base(), 60), notDuplicateOf: [first.place.id] }),
      );
      expect(created).toBe(true);
      expect(place.name).toBe('Laxmi Tailors');
    });

    it('lets a different name, or the same name further than 100 m, through', async () => {
      const at = near(base(), 0, 300);
      await service.create((await newPerson()).id, form({ name: 'Mehta Alterations', location: at }));
      const other = await newPerson();
      const differentName = await service.create(
        other.id,
        form({ name: 'Ganesh Tailors', location: near(at, 40) }),
      );
      expect(differentName.created).toBe(true);
      const farther = await service.create(
        other.id,
        form({ name: 'Mehta Alterations', location: near(at, 0, 150) }),
      );
      expect(farther.created).toBe(true);
    });

    it('lists the most alike first, the nearer of equals first, and never merged places', async () => {
      const at = near(base(), 0, 600);
      const person = await newPerson();
      const exact = await service.create(person.id, form({ name: 'Sai Medical', location: near(at, 80) }));
      const plural = await service.create(
        person.id,
        form({ name: 'Sai Medicals', location: near(at, 20), notDuplicateOf: [exact.place.id] }),
      );
      const longer = await service.create(
        person.id,
        form({
          name: 'Sai Krupa Medical',
          location: near(at, 5),
          notDuplicateOf: [exact.place.id, plural.place.id],
        }),
      );
      const merged = await service.create(
        person.id,
        form({
          name: 'Sai Medical Store',
          location: near(at, 10),
          notDuplicateOf: [exact.place.id, plural.place.id, longer.place.id],
        }),
      );
      await db
        .update(places)
        .set({ status: 'merged', mergedIntoId: exact.place.id })
        .where(eq(places.id, merged.place.id));

      const found = await service.similar('Sai Medical', at);
      expect(found.map((p) => [p.name, p.distanceMeters])).toEqual([
        ['Sai Medicals', 20],
        ['Sai Medical', 80],
        ['Sai Krupa Medical', 5],
      ]);
    });
  });

  it('puts a pin between areas in the nearest one, and refuses one outside them all', async () => {
    const person = await newPerson();
    // About 500 m north of Baner's edge, in no locality's boundary.
    const inGap = near(baner.centroid, 0, 1700);
    const { place } = await service.create(person.id, form({ name: 'Wakad Road Garage', location: inGap }));
    expect(place.area.locality.slug).toBe('baner');

    const outside = await service
      .create(person.id, form({ name: 'Faraway Stores', location: { lat: 18.7, lng: 73.6 } }))
      .catch((error: unknown) => error);
    expect((outside as HttpException).getStatus()).toBe(400);
    expect(body(outside).code).toBe('outside_area');
  });

  it('needs an active category', async () => {
    const person = await newPerson();
    const [retired] = await db
      .insert(categories)
      .values({ slug: `retired-${randomUUID().slice(0, 8)}`, name: 'Retired', isActive: false })
      .returning();
    try {
      const refused = await service
        .create(person.id, form({ name: 'Old Shop', categoryId: retired.id, location: spot(600, 0) }))
        .catch((error: unknown) => error);
      expect(body(refused).issues).toEqual([
        { path: 'categoryId', message: 'Choose a category from the list' },
      ]);
    } finally {
      // Other test files count the seeded categories.
      await db.delete(categories).where(eq(categories.id, retired.id));
    }
  });

  it('blocks profanity, and flags links but not phone numbers in the details', async () => {
    const person = await newPerson();
    const rude = await service
      .create(person.id, form({ name: 'Chutiya Tailors', location: spot(600, 600) }))
      .catch((error: unknown) => error);
    expect(body(rude)).toMatchObject({ code: 'content_not_allowed', issues: [{ path: 'name' }] });

    const { place } = await service.create(
      person.id,
      form({
        name: 'Patil Tailors',
        location: spot(600, 600),
        addressText: 'Call 98765 43210 or see patiltailors.in',
      }),
    );
    const [row] = await db.select().from(places).where(eq(places.id, place.id));
    expect(row.flags).toEqual(['link']);
  });

  it('attaches a photo once, and only the person’s own place photo', async () => {
    const person = await newPerson();
    const photo = await readyPhoto(person.id);
    const { place } = await service.create(
      person.id,
      form({ name: 'Kale Bakery', categoryId: grocery.id, location: spot(600, -600), photoId: photo.id }),
    );
    expect(place.photo).toEqual(photo);

    const reuse = await service
      .create(person.id, form({ name: 'Kulkarni Bakery', location: spot(300, -600), photoId: photo.id }))
      .catch((error: unknown) => error);
    expect(body(reuse).issues).toEqual([{ path: 'photoId', message: 'Add the photo again' }]);

    const requestPhoto = await readyPhoto(person.id, 'request_photo');
    const wrongKind = await service
      .create(person.id, form({ name: 'Kulkarni Bakery', location: spot(300, -600), photoId: requestPhoto.id }))
      .catch((error: unknown) => error);
    expect(body(wrongKind).issues[0].path).toBe('photoId');
  });

  it(`allows ${PLACE_LIMITS.perHour} places an hour and ${PLACE_LIMITS.perDay} a day`, async () => {
    const person = await newPerson();
    // Pins 150 m apart in Hadapsar, away from every other test.
    let next = 0;
    const add = () => {
      const i = next++;
      return service.create(
        person.id,
        form({
          name: `Place number ${i}`,
          location: near(hadapsar.centroid, (i % 6) * 150 - 400, Math.floor(i / 6) * 150 - 400),
        }),
      );
    };
    const olderByHours = (hours: number) =>
      db
        .update(places)
        .set({ createdAt: sql`${places.createdAt} - make_interval(hours => ${hours})` })
        .where(eq(places.createdBy, person.id));

    for (let i = 0; i < PLACE_LIMITS.perHour; i++) await add();
    const hourly = await add().catch((error: unknown) => error);
    expect(hourly).toBeInstanceOf(TooManyRequestsException);
    expect((hourly as TooManyRequestsException).retryAfterSeconds).toBeGreaterThan(3500);

    await olderByHours(2);
    for (let i = 0; i < PLACE_LIMITS.perHour; i++) await add();
    await olderByHours(2);
    for (let i = 0; i < PLACE_LIMITS.perHour; i++) await add();
    await olderByHours(2);
    const daily = await add().catch((error: unknown) => error);
    expect(daily).toBeInstanceOf(TooManyRequestsException);
    // None in the last hour, but the day is full; its oldest is 6 hours old.
    const retry = (daily as TooManyRequestsException).retryAfterSeconds;
    expect(retry).toBeGreaterThan(17 * 3600);
    expect(retry).toBeLessThan(19 * 3600);
  });

  it('reads a merged place with where it went, and a removed one as gone', async () => {
    const person = await newPerson();
    const kept = await service.create(person.id, form({ name: 'Chitale Bandhu', location: spot(-300, 300) }));
    const dupe = await service.create(
      person.id,
      form({ name: 'Chitale Sweets', location: spot(-300, 300), notDuplicateOf: [kept.place.id] }),
    );
    await db
      .update(places)
      .set({ status: 'merged', mergedIntoId: kept.place.id })
      .where(eq(places.id, dupe.place.id));
    expect(await service.get(dupe.place.id)).toMatchObject({
      status: 'merged',
      mergedIntoId: kept.place.id,
    });

    await db.update(places).set({ status: 'removed' }).where(eq(places.id, kept.place.id));
    await expect(service.get(kept.place.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.get(randomUUID())).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('search, for picking a place to suggest', () => {
    // In Kothrud, away from the other tests' places.
    let kothrud: LocalityDto;
    let footwear: string[];

    beforeAll(async () => {
      kothrud = (await new GeoService(db).listLocalities('pune')).find(
        (l) => l.slug === 'kothrud',
      ) as LocalityDto;
      const person = await newPerson();
      const add = async (name: string, east: number, north: number, categoryId = tailoring.id) =>
        (
          await service.create(
            person.id,
            form({ name, categoryId, location: near(kothrud.centroid, east, north) }),
          )
        ).place;
      const shoes = await add('Kothari Footwear', 0, 0);
      const mart = await add('Kothari Shoe Mart', 500, 0);
      await add('Ganesh Kirana', 0, 200, grocery.id);
      const closed = await add('Kothari Bags', 0, -300);
      await db.update(places).set({ status: 'closed' }).where(eq(places.id, closed.id));
      footwear = [shoes.id, mart.id];
    });

    it('finds places by what is typed, best match then nearest, active only', async () => {
      const found = await service.search(kothrud.centroid, { q: 'kotha', limit: 8 });
      expect(found.map((p) => p.name)).toEqual(['Kothari Footwear', 'Kothari Shoe Mart']);
      expect(found.map((p) => p.distanceMeters)).toEqual([0, 500]);
      expect(found[0]).not.toHaveProperty('phone');
    });

    it('tolerates a spelling mistake', async () => {
      const found = await service.search(kothrud.centroid, { q: 'Kothary footware', limit: 8 });
      expect(found[0]?.name).toBe('Kothari Footwear');
    });

    it('lists the nearest places in a category without a name', async () => {
      const found = await service.search(kothrud.centroid, { categoryId: grocery.id, limit: 3 });
      expect(found[0]?.name).toBe('Ganesh Kirana');
      expect(found.every((p) => p.category.id === grocery.id)).toBe(true);
      const tailors = await service.search(kothrud.centroid, { categoryId: tailoring.id, limit: 2 });
      expect(tailors.map((p) => p.id)).toEqual(footwear);
    });
  });

  it('lists the active places in a locality, newest first, page by page', async () => {
    const list = async (cursor?: string) =>
      service.listForLocality(hadapsar.id, { cursor, limit: 25 });
    const first = await list();
    expect(first.items).toHaveLength(25);
    expect(first.items.every((p) => p.localityName === 'Hadapsar')).toBe(true);
    expect(first.items.map((p) => p.id)).toEqual([...first.items.map((p) => p.id)].sort().reverse());
    expect(first.items[0]).not.toHaveProperty('phone');
    expect(first.nextCursor).toBe(first.items[24].id);
    const second = await list(first.nextCursor ?? undefined);
    expect(second.items).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
  });
});
