/**
 * Suggests categories for what someone typed, from each category's name and
 * synonyms (including Hindi and Hinglish words). Shared by the API, which
 * suggests one when a request arrives without a category, and the app, which
 * suggests while the person types (offline too).
 *
 * This file must not import Zod or anything else at runtime: the app imports
 * it through its own path (`@whereisit/shared-models/category-suggest`) so its
 * bundle doesn't take in the schemas.
 */

/** A category with the words people use for it. */
export interface SuggestableCategory {
  name: string;
  synonyms: readonly string[];
}

/** Words in category names too general to suggest a category on their own. */
const GENERIC_NAME_WORDS = new Set([
  'and',
  'or',
  'help',
  'home',
  'shop',
  'store',
  'service',
  'specialty',
  'health',
  'repair',
]);

/** Weight of one word of a category's name, against 1 per word of a matched synonym. */
const NAME_WORD_WEIGHT = 0.5;

/**
 * The best matches first, at most `limit`. Empty when nothing matches. Ties
 * keep the categories' own order.
 */
export function suggestCategories<T extends SuggestableCategory>(
  text: string,
  categories: readonly T[],
  limit = 3,
): T[] {
  const words = tokens(text);
  if (words.length === 0) return [];
  const present = new Set(words);

  return categories
    .map((category, index) => ({ category, index, score: score(category, words, present) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.category);
}

function score(category: SuggestableCategory, words: string[], present: Set<string>): number {
  let total = 0;
  for (const phrase of [category.name, ...category.synonyms]) {
    const phraseWords = tokens(phrase);
    if (phraseWords.length > 0 && containsPhrase(words, phraseWords)) total += phraseWords.length;
  }
  for (const word of tokens(category.name)) {
    if (!GENERIC_NAME_WORDS.has(word) && present.has(word)) total += NAME_WORD_WEIGHT;
  }
  return total;
}

function containsPhrase(words: string[], phrase: string[]): boolean {
  for (let start = 0; start + phrase.length <= words.length; start++) {
    if (phrase.every((word, offset) => words[start + offset] === word)) return true;
  }
  return false;
}

/** Lower-case words in any script, with simple English plurals and "-ing" removed. */
function tokens(text: string): string[] {
  return text
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .map(stem);
}

/** "tailors" and "tailoring" both become "tailor", so the forms people type match. */
function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ing') && word.length - 3 >= 4) return word.slice(0, -3);
  if (word.length > 4 && /(ss|sh|ch|x)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}
