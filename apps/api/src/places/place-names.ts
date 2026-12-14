/**
 * Telling whether two place names probably mean the same place (PLACE-03).
 * Only places within 100 m of each other are compared, so a false match costs
 * one tap ("No, it's different") while a missed one leaves a duplicate on the
 * map. The matching leans towards offering.
 */

/** Two names this similar or more are offered as the same place. */
export const SIMILAR_NAME_THRESHOLD = 0.5;

/**
 * Spellings of the same sound in Hinglish: Lakshmi and Laxmi, Shree and Sri,
 * Ganesha and Ganesh. Applied to both names, so only the comparison changes.
 */
function fold(word: string): string {
  let folded = word
    .replace(/ksh/g, 'x')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/sh/g, 's')
    .replace(/([bcdgjkpt])h/g, '$1')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/ck/g, 'k')
    .replace(/q/g, 'k')
    .replace(/(.)\1+/gu, '$1');
  // Ganesha and Ganesh; Tailors and Tailor. Short words keep theirs ("Das", "Sai").
  if (folded.length > 4) folded = folded.replace(/[as]$/, '');
  return folded;
}

/** Joining words that tell nothing about the place. */
const STOP_WORDS = new Set(['the', 'and', 'of', 'n', 'by']);

/**
 * Words that say what kind of place it is rather than which one: two tailors
 * side by side are different places.
 */
const GENERIC_WORDS = new Set(
  [
    'shop', 'store', 'stores', 'centre', 'center', 'mart', 'market', 'super', 'supermarket',
    'enterprises', 'enterprise', 'traders', 'trading', 'agency', 'agencies', 'services',
    'service', 'works', 'company', 'co', 'pvt', 'ltd', 'private', 'limited', 'india', 'new',
    'shri', 'shree', 'sri', 'tailor', 'tailors', 'tailoring', 'general', 'kirana', 'provision',
    'provisions', 'medical', 'medicals', 'chemist', 'chemists', 'pharmacy', 'salon', 'parlour',
    'parlor', 'beauty', 'unisex', 'hotel', 'restaurant', 'cafe', 'sweets', 'sweet', 'bakery',
    'bakers', 'hardware', 'electricals', 'electrical', 'electronics', 'repair', 'repairs',
    'mobile', 'mobiles', 'laundry', 'dry', 'cleaners', 'clinic', 'dental', 'hospital', 'house',
    'pizza', 'dukan', 'dukaan', 'bhandar', 'vastralay', 'kendra', 'garage', 'auto', 'motors',
    'footwear', 'opticals', 'optical', 'jewellers', 'jewellery', 'stationery', 'xerox',
  ].map(fold),
);

/** Lower case, accents off, possessives and punctuation gone, before folding. */
function plainWords(name: string): string[] {
  return name
    .normalize('NFKD')
    // Latin accents only: Devanagari vowel signs are combining marks too, and must stay.
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]s\b/g, '')
    .replace(/['’.]/g, '')
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word && !STOP_WORDS.has(word));
}

/** Words folded for comparing spellings. */
function words(name: string): string[] {
  return plainWords(name).map(fold);
}

/** Words that name this place in particular. */
function distinctive(list: readonly string[]): string[] {
  return list.filter((word) => word.length >= 3 && !GENERIC_WORDS.has(word));
}

/** Trigrams as pg_trgm makes them: each word padded with two spaces before and one after. */
function trigrams(list: readonly string[]): Set<string> {
  const grams = new Set<string>();
  for (const word of list) {
    const padded = [...`  ${word} `];
    for (let i = 0; i + 3 <= padded.length; i++) grams.add(padded.slice(i, i + 3).join(''));
  }
  return grams;
}

/** Shared trigrams over all trigrams, 0 to 1, like pg_trgm's `similarity()`. */
function trigramSimilarity(a: readonly string[], b: readonly string[]): number {
  const left = trigrams(a);
  const right = trigrams(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const gram of left) if (right.has(gram)) shared++;
  return shared / (left.size + right.size - shared);
}

/** Every word of the shorter list is in the longer one. */
function contained(a: readonly string[], b: readonly string[]): boolean {
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return shorter.every((word) => longer.includes(word));
}

/** Score for one name inside the other: alike, but less than the same name spelt differently. */
const CONTAINED_SCORE = 0.6;

/**
 * How alike two place names are, 0 to 1. When both names have words of their
 * own ("Lakshmi" in "Lakshmi Tailors"), only those are compared, so "Lakshmi
 * Tailors" and "Ganesh Tailors" differ. Otherwise the whole names are. Either
 * way, one name's words inside the other's ("Sai" in "Sai Krupa Medical",
 * "Tailors" in "Lakshmi Tailors") count as alike.
 */
export function nameSimilarity(a: string, b: string): number {
  const left = words(a);
  const right = words(b);
  if (left.length === 0 || right.length === 0) return 0;
  const ownLeft = distinctive(left);
  const ownRight = distinctive(right);
  const [x, y] = ownLeft.length > 0 && ownRight.length > 0 ? [ownLeft, ownRight] : [left, right];
  return Math.max(trigramSimilarity(x, y), contained(x, y) ? CONTAINED_SCORE : 0);
}

export function isSimilarName(a: string, b: string): boolean {
  return nameSimilarity(a, b) >= SIMILAR_NAME_THRESHOLD;
}

/** Names scoring this or more against what was typed are shown in place search. */
export const SEARCH_MATCH_THRESHOLD = 0.3;

/**
 * How well a place's name matches what someone is typing, 0 to 1, for place
 * search: the average over the typed words of how well each matches its best
 * word in the name. A typed word starting a word of the name ("laks" in
 * "Lakshmi Tailors", or "laxmi" as Lakshmi is spelt) matches fully; otherwise
 * trigrams catch typos ("Tailers", "Kothary").
 */
export function searchScore(query: string, name: string): number {
  const typed = plainWords(query);
  const plain = plainWords(name);
  if (typed.length === 0 || plain.length === 0) return 0;
  const folded = plain.map(fold);
  const scores = typed.map((word) => {
    const f = fold(word);
    if (plain.some((w) => w.startsWith(word)) || folded.some((w) => w.startsWith(f))) return 1;
    return Math.max(...folded.map((w) => trigramSimilarity([f], [w])));
  });
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}
