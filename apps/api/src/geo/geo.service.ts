import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { AreaDto, CityDto, LatLng, LocalityDto } from '@whereisit/shared-models';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { DB, type Database } from '../db/database';
import { cities, localities } from '../db/schema';

@Injectable()
export class GeoService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Cities open to people in the app. */
  listLaunchedCities(): Promise<CityDto[]> {
    return this.db
      .select({
        id: cities.id,
        slug: cities.slug,
        name: cities.name,
        state: cities.state,
        centroid: cities.centroid,
      })
      .from(cities)
      .where(eq(cities.isLaunched, true))
      .orderBy(asc(cities.name));
  }

  async listLocalities(citySlug: string): Promise<LocalityDto[]> {
    const [city] = await this.db
      .select({ id: cities.id })
      .from(cities)
      .where(and(eq(cities.slug, citySlug), eq(cities.isLaunched, true)))
      .limit(1);
    if (!city) {
      throw new NotFoundException(`We're not in a city called "${citySlug}" yet.`);
    }
    const rows = await this.db
      .select({
        id: localities.id,
        slug: localities.slug,
        name: localities.name,
        centroid: localities.centroid,
      })
      .from(localities)
      .where(and(eq(localities.cityId, city.id), eq(localities.isActive, true)))
      .orderBy(asc(localities.name));
    return rows.map((row) => ({ ...row, citySlug }));
  }

  /**
   * A locality with its city, by locality id. With `activeOnly`, only one people
   * can pick now (active, in a launched city); without it, also one retired
   * since, so a saved home area still shows.
   */
  async findArea(localityId: string, { activeOnly = false } = {}): Promise<AreaDto | null> {
    const [row] = await this.areaQuery()
      .where(
        activeOnly
          ? and(
              eq(localities.id, localityId),
              eq(localities.isActive, true),
              eq(cities.isLaunched, true),
            )
          : eq(localities.id, localityId),
      )
      .limit(1);
    return row ? toArea(row) : null;
  }

  /** Several areas by locality id, retired ones included, for lists of requests. */
  async findAreas(localityIds: readonly string[]): Promise<Map<string, AreaDto>> {
    const unique = [...new Set(localityIds)];
    if (unique.length === 0) return new Map();
    const rows = await this.areaQuery().where(inArray(localities.id, unique));
    return new Map(rows.map((row) => [row.locality.id, toArea(row)]));
  }

  /** City names by id. */
  async cityNames(cityIds: readonly string[]): Promise<Map<string, string>> {
    const unique = [...new Set(cityIds)];
    if (unique.length === 0) return new Map();
    const rows = await this.db
      .select({ id: cities.id, name: cities.name })
      .from(cities)
      .where(inArray(cities.id, unique));
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  /**
   * The area a place's pin is in: the locality whose boundary contains it, else
   * the nearest one whose boundary is within `maxGapMeters` (boundaries can
   * leave gaps between neighbours). Null outside every area we cover.
   */
  async findAreaForPin(point: LatLng, maxGapMeters = 1000): Promise<AreaDto | null> {
    const location = sql`ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)`;
    const [row] = await this.areaQuery()
      .where(
        and(
          eq(localities.isActive, true),
          eq(cities.isLaunched, true),
          sql`ST_DWithin(${localities.boundary}::geography, ${location}::geography, ${maxGapMeters})`,
        ),
      )
      // Containing boundaries first (distance 0), then the nearest boundary, then the nearest centre.
      .orderBy(
        sql`ST_Distance(${localities.boundary}::geography, ${location}::geography)`,
        sql`${localities.centroid} <-> ${location}`,
      )
      .limit(1);
    return row ? toArea(row) : null;
  }

  /** A launched city by slug. */
  async findLaunchedCity(citySlug: string): Promise<CityDto | null> {
    const [city] = await this.db
      .select({
        id: cities.id,
        slug: cities.slug,
        name: cities.name,
        state: cities.state,
        centroid: cities.centroid,
      })
      .from(cities)
      .where(and(eq(cities.slug, citySlug), eq(cities.isLaunched, true)))
      .limit(1);
    return city ?? null;
  }

  private areaQuery() {
    return this.db
      .select({
        locality: {
          id: localities.id,
          slug: localities.slug,
          name: localities.name,
          centroid: localities.centroid,
        },
        city: {
          id: cities.id,
          slug: cities.slug,
          name: cities.name,
          state: cities.state,
          centroid: cities.centroid,
        },
      })
      .from(localities)
      .innerJoin(cities, eq(cities.id, localities.cityId))
      .$dynamic();
  }

  /**
   * The locality whose boundary contains the point. Where boundaries overlap,
   * the one with the nearest centroid wins. Null when no launched locality
   * covers the point, so the app falls back to a manual choice.
   */
  async resolveLocality(point: LatLng): Promise<LocalityDto | null> {
    const location = sql`ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)`;
    const [row] = await this.db
      .select({
        id: localities.id,
        slug: localities.slug,
        name: localities.name,
        centroid: localities.centroid,
        citySlug: cities.slug,
      })
      .from(localities)
      .innerJoin(cities, eq(cities.id, localities.cityId))
      .where(
        and(
          eq(localities.isActive, true),
          eq(cities.isLaunched, true),
          sql`ST_Contains(${localities.boundary}, ${location})`,
        ),
      )
      .orderBy(sql`${localities.centroid} <-> ${location}`)
      .limit(1);
    return row ?? null;
  }
}

function toArea(row: {
  locality: Omit<AreaDto['locality'], 'citySlug'>;
  city: AreaDto['city'];
}): AreaDto {
  return { city: row.city, locality: { ...row.locality, citySlug: row.city.slug } };
}
