/**
 * Words that block a post (ASK-04, MOD-03): clear profanity and slurs in
 * English, romanised Hindi (Hinglish) and Devanagari. Kept deliberately short:
 * a false positive stops someone asking for help, and moderators review the
 * rest through reports (S09).
 *
 * Left out on purpose, because people use them innocently here: words that
 * also mean an animal or a relative (kutta, gadha, ullu, saala), names and
 * surnames (Dick, Shitole), and two-letter abbreviations (bc, mc).
 */

/** Blocked when a word is exactly one of these, after normalising. */
export const PROFANE_WORDS: readonly string[] = [
  // English
  'arse',
  'arsehole',
  'asshole',
  'assholes',
  'bastard',
  'bastards',
  'bitch',
  'bitches',
  'bitchy',
  'bullshit',
  'cunt',
  'cunts',
  'faggot',
  'nigga',
  'nigger',
  'retard',
  'retarded',
  'shit',
  'shits',
  'shitty',
  'slut',
  'sluts',
  'twat',
  'whore',
  'whores',
  // Hinglish
  'bhosda',
  'bhosdi',
  'bhosdike',
  'bhosdiwale',
  'bsdk',
  'chodu',
  'gaand',
  'gaandu',
  'gandu',
  'haraami',
  'harami',
  'haramkhor',
  'haramzada',
  'haramzade',
  'jhaatu',
  'lauda',
  'lawda',
  'lund',
  'randi',
  'randwa',
  // Devanagari
  'गांडू',
  'गान्डू',
  'चूतिया',
  'चुतिया',
  'भोसडी',
  'भोसड़ी',
  'मादरचोद',
  'भेनचोद',
  'बहनचोद',
  'रंडी',
  'लंड',
  'लौड़ा',
  'हरामी',
  'हरामज़ादा',
];

/**
 * Blocked when a word contains one of these anywhere: they have no innocent
 * use inside another word ("motherfucker", "chutiyapa", "behenchod").
 */
export const PROFANE_FRAGMENTS: readonly string[] = [
  'fuck',
  'chutiy',
  'chootiy',
  'madarchod',
  'maderchod',
  'madharchod',
  'bhenchod',
  'behenchod',
  'benchod',
  'behnchod',
  'bhanchod',
];
