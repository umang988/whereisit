import { sql } from 'drizzle-orm';
import { customType, timestamp, uuid } from 'drizzle-orm/pg-core';
import { uuidv7 } from 'uuidv7';
import { parsePointEwkb, type PointLatLng } from '../ewkb';

/** Time-ordered UUID v7 primary key, generated in the application. */
export const id = () =>
  uuid('id')
    .primaryKey()
    .$defaultFn(() => uuidv7());

export const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** A WGS84 point (SRID 4326). Read and written as { lat, lng }. */
export const geoPoint = customType<{ data: PointLatLng; driverData: string }>({
  dataType() {
    return 'geometry(Point,4326)';
  },
  toDriver(value) {
    return sql`ST_SetSRID(ST_MakePoint(${value.lng}, ${value.lat}), 4326)`;
  },
  fromDriver(value) {
    return parsePointEwkb(value);
  },
});

/**
 * A WGS84 multipolygon (SRID 4326), e.g. a locality boundary. Kept as the raw
 * EWKB hex: boundaries are written and queried with PostGIS SQL, never parsed
 * in the application.
 */
export const multiPolygon = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'geometry(MultiPolygon,4326)';
  },
});
