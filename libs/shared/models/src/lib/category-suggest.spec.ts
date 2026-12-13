import { suggestCategories } from './category-suggest';

/** A few categories as the development seed has them. */
const categories = [
  {
    slug: 'home-repairs',
    name: 'Home repairs',
    synonyms: ['plumber', 'electrician', 'carpenter', 'painter', 'mistri', 'leak', 'wiring'],
  },
  {
    slug: 'appliance-repair',
    name: 'Appliance repair',
    synonyms: ['ac repair', 'ac service', 'fridge', 'washing machine', 'geyser', 'ro service'],
  },
  {
    slug: 'cleaning-domestic-help',
    name: 'Cleaning and domestic help',
    synonyms: ['maid', 'bai', 'cook', 'house help', 'deep cleaning', 'pest control'],
  },
  {
    slug: 'tiffin-home-food',
    name: 'Tiffin and home food',
    synonyms: ['tiffin', 'dabba', 'mess', 'home cooked', 'meal service'],
  },
  {
    slug: 'tailoring',
    name: 'Tailoring and alterations',
    synonyms: ['tailor', 'darzi', 'alteration', 'stitching', 'blouse'],
  },
  {
    slug: 'laundry',
    name: 'Laundry and ironing',
    synonyms: ['dhobi', 'istri', 'press', 'dry cleaning', 'laundry'],
  },
];

const top = (text: string) => suggestCategories(text, categories)[0]?.slug;

describe('suggestCategories', () => {
  it.each([
    ['Tailor who can alter a blazer by Friday', 'tailoring'],
    ['Need a plumber today, the kitchen sink leaks', 'home-repairs'],
    ['AC service in Baner before summer', 'appliance-repair'],
    ['Darzi for blouse stitching', 'tailoring'],
    ['Good tiffins near Hinjewadi?', 'tiffin-home-food'],
    ['Who repairs WASHING MACHINES?', 'appliance-repair'],
    ['Someone for deep cleaning a 2BHK', 'cleaning-domestic-help'],
    ['Ironing and dry cleaning pickup', 'laundry'],
  ])('suggests from %j', (text, slug) => {
    expect(top(text)).toBe(slug);
  });

  it('matches a whole phrase only, not its words apart', () => {
    // "service" alone is not "ac service".
    expect(suggestCategories('Any good service centre for my bike?', categories)).toEqual([]);
  });

  it('ranks the category with more matches first and returns at most the limit', () => {
    const slugs = suggestCategories('dry cleaning and a tailor for alteration', categories, 2).map(
      (c) => c.slug,
    );
    expect(slugs).toEqual(['tailoring', 'laundry']);
  });

  it('answers nothing for empty text or no match', () => {
    expect(suggestCategories('', categories)).toEqual([]);
    expect(suggestCategories('   ', categories)).toEqual([]);
    expect(suggestCategories('Where to buy a gas stove?', categories)).toEqual([]);
  });

  it('does not suggest from general words in category names', () => {
    expect(suggestCategories('Can someone help me find a shop?', categories)).toEqual([]);
  });

  it('reads words in other scripts', () => {
    const withHindi = [{ slug: 'tailoring', name: 'Tailoring', synonyms: ['दर्जी'] }];
    expect(suggestCategories('अच्छा दर्जी चाहिए', withHindi).map((c) => c.slug)).toEqual([
      'tailoring',
    ]);
  });
});
