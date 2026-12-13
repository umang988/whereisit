import { boolean, index, pgTable, text, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { geoPoint, id, multiPolygon, timestamps } from './columns';

export const cities = pgTable('cities', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  state: text('state').notNull(),
  countryCode: varchar('country_code', { length: 2 }).notNull().default('IN'),
  centroid: geoPoint('centroid').notNull(),
  /** Only launched cities are offered to people in the app. */
  isLaunched: boolean('is_launched').notNull().default(false),
  ...timestamps,
});

export const localities = pgTable(
  'localities',
  {
    id: id(),
    cityId: uuid('city_id')
      .notNull()
      .references(() => cities.id, { onDelete: 'restrict' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    centroid: geoPoint('centroid').notNull(),
    boundary: multiPolygon('boundary'),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('localities_city_slug_uq').on(t.cityId, t.slug),
    index('localities_boundary_gix').using('gist', t.boundary),
    index('localities_centroid_gix').using('gist', t.centroid),
  ],
);
