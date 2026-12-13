import { latLngQuerySchema, slugSchema } from './geo';

describe('latLngQuerySchema', () => {
  it('coerces query-string numbers', () => {
    expect(latLngQuerySchema.parse({ lat: '18.559', lng: '73.7868' })).toEqual({
      lat: 18.559,
      lng: 73.7868,
    });
  });

  it.each([
    [{ lat: '91', lng: '73' }],
    [{ lat: '18', lng: '-181' }],
    [{ lat: 'north', lng: '73' }],
    [{ lat: '18' }],
  ])('rejects %j', (input) => {
    expect(latLngQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe('slugSchema', () => {
  it.each(['pune', 'viman-nagar', 'sector-21'])('accepts %s', (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });

  it.each(['Pune', 'viman nagar', '-baner', 'baner-', 'a--b', ''])('rejects %j', (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(false);
  });
});
