import { feedQuerySchema } from './feed';
import { searchPlacesQuerySchema } from './places';
import { createSuggestionSchema, SUGGESTION_BODY_MAX } from './suggestions';

const valid = {
  clientRef: '0193a000-0000-7000-8000-0000000000c1',
  body: 'Did my suit in 2 days at a fair price. Ask for Ravi.',
  knowledgeSource: 'regular',
  affiliation: 'none',
};

describe('createSuggestionSchema', () => {
  it('takes advice without a place', () => {
    expect(createSuggestionSchema.parse(valid)).toEqual({ ...valid, placeId: null });
  });

  it('keeps paragraphs and tidies spaces', () => {
    const parsed = createSuggestionSchema.parse({
      ...valid,
      body: '  Fair   price.\r\n\r\n\r\nAsk for Ravi. ',
    });
    expect(parsed.body).toBe('Fair price.\n\nAsk for Ravi.');
  });

  it.each([
    ['too short', { body: 'Good one' }, 'body'],
    ['too long', { body: 'a'.repeat(SUGGESTION_BODY_MAX + 1) }, 'body'],
    ['spaces only', { body: '            ' }, 'body'],
    ['no way of knowing', { knowledgeSource: undefined }, 'knowledgeSource'],
    ['an unknown way of knowing', { knowledgeSource: 'online' }, 'knowledgeSource'],
    // The connection is asked, never assumed.
    ['no answer about a connection', { affiliation: undefined }, 'affiliation'],
    ['a place that is not an id', { placeId: 'lakshmi' }, 'placeId'],
  ])('refuses %s', (_, change, path) => {
    const result = createSuggestionSchema.safeParse({ ...valid, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain(path);
  });
});

describe('feedQuerySchema', () => {
  const localityId = '0193a000-0000-7000-8000-000000000011';

  it('defaults to 5 km, every category and 20 requests', () => {
    expect(feedQuerySchema.parse({ localityId })).toEqual({ localityId, radiusKm: 5, limit: 20 });
  });

  it('reads categories from a comma-separated list', () => {
    const a = '0193a000-0000-7000-8000-0000000000c1';
    const b = '0193a000-0000-7000-8000-0000000000c2';
    expect(feedQuerySchema.parse({ localityId, categoryIds: `${a},${b}` }).categoryIds).toEqual([a, b]);
  });

  it.each([
    ['a radius over 25 km', { radiusKm: '26' }],
    ['a category that is not an id', { categoryIds: 'tailoring' }],
    ['a made-up cursor', { cursor: '2.0193a000-0000-7000-8000-0000000000c1' }],
  ])('refuses %s', (_, change) => {
    expect(feedQuerySchema.safeParse({ localityId, ...change }).success).toBe(false);
  });
});

describe('searchPlacesQuerySchema', () => {
  const point = { lat: '18.559', lng: '73.7868' };

  it('searches by name, tidying the words', () => {
    expect(searchPlacesQuerySchema.parse({ ...point, q: '  laxmi   tailors ' })).toEqual({
      lat: 18.559,
      lng: 73.7868,
      q: 'laxmi tailors',
      limit: 8,
    });
  });

  it('lists a category nearby without a name', () => {
    const categoryId = '0193a000-0000-7000-8000-0000000000c1';
    expect(searchPlacesQuerySchema.parse({ ...point, q: ' ', categoryId })).toEqual({
      lat: 18.559,
      lng: 73.7868,
      categoryId,
      limit: 8,
    });
  });

  it('needs a name or a category', () => {
    expect(searchPlacesQuerySchema.safeParse(point).success).toBe(false);
    expect(searchPlacesQuerySchema.safeParse({ ...point, q: '   ' }).success).toBe(false);
  });
});
