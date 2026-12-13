import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../database';
import { categories, cities, localities } from '../schema';
import { CATEGORIES } from './categories';
import { DEV_CITY, DEV_LOCALITIES } from './dev-city';

/** Idempotent: safe to run again; it updates existing rows by slug. */
export async function seedDevData(db: Database): Promise<void> {
  await db.transaction(async (tx) => {
    const cityValues = {
      slug: DEV_CITY.slug,
      name: DEV_CITY.name,
      state: DEV_CITY.state,
      centroid: { lat: DEV_CITY.lat, lng: DEV_CITY.lng },
      isLaunched: true,
    };
    const [city] = await tx
      .insert(cities)
      .values(cityValues)
      .onConflictDoUpdate({
        target: cities.slug,
        set: {
          name: cityValues.name,
          state: cityValues.state,
          centroid: cityValues.centroid,
          isLaunched: true,
        },
      })
      .returning({ id: cities.id });

    for (const loc of DEV_LOCALITIES) {
      const centroid = { lat: loc.lat, lng: loc.lng };
      await tx
        .insert(localities)
        .values({ cityId: city.id, slug: loc.slug, name: loc.name, centroid })
        .onConflictDoUpdate({
          target: [localities.cityId, localities.slug],
          set: { name: loc.name, centroid, isActive: true },
        });
      // Approximate circular boundary: development data only (see dev-city.ts).
      await tx
        .update(localities)
        .set({
          boundary: sql`ST_Multi(ST_Buffer(${localities.centroid}::geography, ${loc.radiusM})::geometry)`,
        })
        .where(and(eq(localities.cityId, city.id), eq(localities.slug, loc.slug)));
    }

    for (const [index, cat] of CATEGORIES.entries()) {
      const values = {
        slug: cat.slug,
        name: cat.name,
        synonyms: cat.synonyms,
        sortOrder: index * 10,
      };
      await tx
        .insert(categories)
        .values(values)
        .onConflictDoUpdate({
          target: categories.slug,
          set: {
            name: values.name,
            synonyms: values.synonyms,
            sortOrder: values.sortOrder,
            isActive: true,
          },
        });
    }
  });
}
