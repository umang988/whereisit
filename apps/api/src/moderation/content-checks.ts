import { PROFANE_FRAGMENTS, PROFANE_WORDS } from './profanity';

/** Same values as the `content_flag` database enum. */
export type ContentFlag = 'phone_number' | 'link' | 'email';

export interface TextField {
  /** The request field, such as `title`, so the app can point at it. */
  path: string;
  value: string | null | undefined;
}

export interface ContentCheckResult {
  /** Fields with profanity. The post is refused until they change (ASK-04). */
  blocked: string[];
  /** Contact details and links. The post goes up, and moderators review it (ASK-04). */
  flags: ContentFlag[];
}

/**
 * Automatic checks on user text (ASK-04, the R1 part of MOD-03). Profanity
 * blocks; phone numbers, links and emails are only flagged, because a person
 * may share them innocently and a moderator decides.
 */
export function checkContent(fields: readonly TextField[]): ContentCheckResult {
  const blocked: string[] = [];
  const flags = new Set<ContentFlag>();
  for (const { path, value } of fields) {
    if (!value) continue;
    if (hasProfanity(value)) blocked.push(path);
    for (const flag of contactFlags(value)) flags.add(flag);
  }
  const order: ContentFlag[] = ['phone_number', 'link', 'email'];
  return { blocked, flags: order.filter((flag) => flags.has(flag)) };
}

/** Common character swaps used to dodge filters: "5h1t", "b!tch", "a$$". */
const LOOKALIKES: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
};

function normalise(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[013457@$!]/g, (char) => LOOKALIKES[char] ?? char);
}

/** "shiiit" and "asshole" both lose their repeats, so stretched spellings match too. */
const collapse = (word: string) => word.replace(/(.)\1+/gu, '$1');

const BLOCKED_WORDS = new Set(PROFANE_WORDS.map((word) => collapse(normalise(word))));
const BLOCKED_FRAGMENTS = PROFANE_FRAGMENTS.map((fragment) => collapse(normalise(fragment)));

function hasProfanity(text: string): boolean {
  const words = normalise(text)
    .split(/[^\p{L}\p{M}]+/u)
    .filter(Boolean)
    .map(collapse);
  return words.some(
    (word) =>
      BLOCKED_WORDS.has(word) || BLOCKED_FRAGMENTS.some((fragment) => word.includes(fragment)),
  );
}

/** Ten or more digits in a row, allowing spaces, dots, dashes and brackets: a phone number. */
const PHONE = /(?<!\p{Nd})(?:\p{Nd}[\s.\-()/]{0,2}){9,}\p{Nd}(?!\p{Nd})/u;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const WEB_ADDRESS = /\b(?:https?:\/\/|www\.)\S/i;
/**
 * A bare domain such as `justdial.com` or `wa.me/98…`. Lower-case endings
 * only, so a missing space after a full stop ("Baner.In the evening") isn't one.
 */
const BARE_DOMAIN =
  /\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|in|net|org|co|io|app|me|ly|gl|info|biz|xyz|shop|store|site|online|link|page)\b/;

function contactFlags(text: string): ContentFlag[] {
  const flags: ContentFlag[] = [];
  if (PHONE.test(text)) flags.push('phone_number');
  // An email's domain is not a link of its own.
  const withoutEmails = text.replace(EMAIL, ' ');
  if (WEB_ADDRESS.test(withoutEmails) || BARE_DOMAIN.test(withoutEmails)) flags.push('link');
  if (withoutEmails !== text) flags.push('email');
  return flags;
}
