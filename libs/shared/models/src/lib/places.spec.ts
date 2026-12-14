import { geoSearchQuerySchema } from './geo';
import {
  createPlaceSchema,
  placeHoursSchema,
  placePhoneSchema,
  similarPlacesQuerySchema,
} from './places';

const valid = {
  clientRef: '0193a000-0000-7000-8000-0000000000c1',
  name: 'Lakshmi Tailors',
  categoryId: '0193a000-0000-7000-8000-000000000021',
  location: { lat: 18.5591, lng: 73.7868 },
};

describe('createPlaceSchema', () => {
  it('fills the optional fields', () => {
    expect(createPlaceSchema.parse(valid)).toEqual({
      ...valid,
      addressText: null,
      phone: null,
      hours: null,
      photoId: null,
      notDuplicateOf: [],
    });
  });

  it('tidies spaces in the name and address, and treats a blank address as none', () => {
    const parsed = createPlaceSchema.parse({
      ...valid,
      name: '  Lakshmi   Tailors\t',
      addressText: ' Shop 4,\n  opposite   the bus stop ',
    });
    expect(parsed.name).toBe('Lakshmi Tailors');
    expect(parsed.addressText).toBe('Shop 4, opposite the bus stop');
    expect(createPlaceSchema.parse({ ...valid, addressText: '   ' }).addressText).toBeNull();
  });

  it.each([
    ['a one-letter name', { name: ' L ' }],
    ['a name that is too long', { name: 'x'.repeat(81) }],
    ['an address that is too long', { addressText: 'x'.repeat(201) }],
    ['a pin off the globe', { location: { lat: 91, lng: 73 } }],
    ['no category', { categoryId: undefined }],
    ['a bad phone number', { phone: '12345' }],
  ])('refuses %s', (_, change) => {
    expect(createPlaceSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});

describe('placePhoneSchema', () => {
  it.each([
    ['98765 43210', '+919876543210'],
    ['+91 98765-43210', '+919876543210'],
    ['09876543210', '+919876543210'],
    ['020 2567 8901', '+912025678901'],
    ['(020) 2567-8901', '+912025678901'],
    ['+91 20 2567 8901', '+912025678901'],
    ['0091 80 4123 4567', '+918041234567'],
  ])('reads %j as %s', (input, expected) => {
    expect(placePhoneSchema.parse(input)).toBe(expected);
  });

  it.each(['2567 8901', '1800 123 4567', '+1 415 555 0100', '98765 4321', 'call me'])(
    'refuses %j',
    (input) => {
      expect(placePhoneSchema.safeParse(input).success).toBe(false);
    },
  );
});

describe('placeHoursSchema', () => {
  it('keeps closed days once each, in week order', () => {
    expect(
      placeHoursSchema.parse({ opens: '10:00', closes: '20:30', closedDays: ['sun', 'mon', 'sun'] }),
    ).toEqual({ opens: '10:00', closes: '20:30', closedDays: ['mon', 'sun'] });
  });

  it('allows closing after midnight', () => {
    expect(placeHoursSchema.safeParse({ opens: '18:00', closes: '02:00' }).success).toBe(true);
  });

  it.each([
    ['the same opening and closing time', { opens: '10:00', closes: '10:00' }],
    ['a time that is not a time', { opens: '25:00', closes: '20:00' }],
    ['a 12-hour time', { opens: '10:00 am', closes: '8:00 pm' }],
    [
      'closed every day',
      { opens: '10:00', closes: '20:00', closedDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] },
    ],
  ])('refuses %s', (_, hours) => {
    expect(placeHoursSchema.safeParse(hours).success).toBe(false);
  });
});

describe('similarPlacesQuerySchema', () => {
  it('reads the pin from the query string', () => {
    expect(
      similarPlacesQuerySchema.parse({ name: ' Laxmi  Tailors ', lat: '18.5591', lng: '73.7868' }),
    ).toEqual({ name: 'Laxmi Tailors', lat: 18.5591, lng: 73.7868 });
  });
});

describe('geoSearchQuerySchema', () => {
  it('trims the words and needs a city', () => {
    expect(geoSearchQuerySchema.parse({ q: ' Baner ', citySlug: 'pune' })).toEqual({
      q: 'Baner',
      citySlug: 'pune',
    });
    expect(geoSearchQuerySchema.safeParse({ q: 'B', citySlug: 'pune' }).success).toBe(false);
    expect(geoSearchQuerySchema.safeParse({ q: 'Baner' }).success).toBe(false);
  });
});
