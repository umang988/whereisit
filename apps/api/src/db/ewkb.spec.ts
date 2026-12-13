import { parsePointEwkb } from './ewkb';

describe('parsePointEwkb', () => {
  it('reads a little-endian point with SRID 4326', () => {
    // ST_SetSRID(ST_MakePoint(73.78, 18.55), 4326) as returned by Postgres
    expect(parsePointEwkb('0101000020E610000052B81E85EB715240CDCCCCCCCC8C3240')).toEqual({
      lng: 73.78,
      lat: 18.55,
    });
  });

  it('reads a big-endian point without SRID', () => {
    const buf = Buffer.alloc(21);
    buf.writeUInt8(0, 0);
    buf.writeUInt32BE(1, 1);
    buf.writeDoubleBE(73.9143, 5);
    buf.writeDoubleBE(18.5679, 13);
    expect(parsePointEwkb(buf.toString('hex'))).toEqual({ lng: 73.9143, lat: 18.5679 });
  });

  it('rejects other geometry types', () => {
    // A LINESTRING header (type 2) with SRID
    expect(() => parsePointEwkb('0102000020E6100000' + '00'.repeat(40))).toThrow(
      'Expected a point',
    );
  });

  it('rejects values that are too short', () => {
    expect(() => parsePointEwkb('0101')).toThrow('too short');
  });
});
