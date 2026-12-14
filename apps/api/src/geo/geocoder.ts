import { Inject, Injectable } from '@nestjs/common';
import type { CityDto, GeoSearchResultDto } from '@whereisit/shared-models';
import { and, asc, eq, sql } from 'drizzle-orm';
import { DB, type Database } from '../db/database';
import { localities } from '../db/schema';

/**
 * Turns words into a spot on the map ("type the address instead", PLACE-01).
 * The app asks the API, never a provider directly: provider keys stay on the
 * server, and the provider can change without an app release. The provider is
 * chosen in the maps spike (ADR-008); until then `LocalityGeocoder` answers.
 */
export abstract class Geocoder {
  /** At most 5 spots in the city, best first. */
  abstract search(query: string, city: CityDto): Promise<GeoSearchResultDto[]>;
}

/** Escapes LIKE's wildcards, so "50%" is searched as typed. */
function likeLiteral(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Finds our own localities by name, with no provider and no key: typing
 * "Shop 4, Baner Road" moves the map to Baner, and the person puts the pin on
 * the exact place. Roads and landmarks need a provider.
 */
@Injectable()
export class LocalityGeocoder extends Geocoder {
  constructor(@Inject(DB) private readonly db: Database) {
    super();
  }

  async search(query: string, city: CityDto): Promise<GeoSearchResultDto[]> {
    const typed = query.trim().toLowerCase();
    const rows = await this.db
      .select({ name: localities.name, centroid: localities.centroid })
      .from(localities)
      .where(
        and(
          eq(localities.cityId, city.id),
          eq(localities.isActive, true),
          // The locality's name in the words ("near Baner bus stop"), or the words in its name ("ban").
          sql`(${typed} like '%' || lower(${localities.name}) || '%'
            or lower(${localities.name}) like ${`%${likeLiteral(typed)}%`})`,
        ),
      )
      .orderBy(
        // A name that starts with the words first, then alphabetical.
        sql`lower(${localities.name}) like ${`${likeLiteral(typed)}%`} desc`,
        asc(localities.name),
      )
      .limit(5);
    return rows.map((row) => ({ label: row.name, detail: city.name, point: row.centroid }));
  }
}
