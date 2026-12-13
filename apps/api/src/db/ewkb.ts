export interface PointLatLng {
  lat: number;
  lng: number;
}

const SRID_FLAG = 0x20000000;
const Z_FLAG = 0x80000000;
const M_FLAG = 0x40000000;
const POINT = 1;

/**
 * Parses a 2D point in PostGIS EWKB hex form, which is how Postgres returns
 * geometry columns over the wire (for example
 * `0101000020E6100000...` for SRID 4326).
 */
export function parsePointEwkb(hex: string): PointLatLng {
  const buf = Buffer.from(hex, 'hex');
  if (buf.length < 21) {
    throw new Error('EWKB value is too short to be a point');
  }
  const littleEndian = buf.readUInt8(0) === 1;
  const readUInt32 = (offset: number) =>
    littleEndian ? buf.readUInt32LE(offset) : buf.readUInt32BE(offset);
  const readDouble = (offset: number) =>
    littleEndian ? buf.readDoubleLE(offset) : buf.readDoubleBE(offset);

  const type = readUInt32(1);
  if (type & (Z_FLAG | M_FLAG)) {
    throw new Error('Only 2D points are supported');
  }
  const geometryType = type & 0x0fffffff & ~SRID_FLAG;
  if (geometryType !== POINT) {
    throw new Error(`Expected a point, got geometry type ${geometryType}`);
  }
  const offset = type & SRID_FLAG ? 9 : 5;
  return { lng: readDouble(offset), lat: readDouble(offset + 8) };
}
