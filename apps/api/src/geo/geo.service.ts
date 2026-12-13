import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { AreaDto, CityDto, LatLng, LocalityDto } from '@whereisit/shared-models';
import { and, asc, eq, sql } from 'drizzle-orm';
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
    const [row] = await this.db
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
    return row ? { city: row.city, locality: { ...row.locality, citySlug: row.city.slug } } : null;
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
