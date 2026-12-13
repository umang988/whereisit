import { compile } from 'sass';

/**
 * Compiles the real token stylesheet and checks WCAG 2.2 AA contrast for every
 * pair the UI relies on, in light and dark mode. When the visual identity
 * replaces the placeholder palette, this test keeps it accessible.
 */

const css = compile(`${import.meta.dirname}/wi-tokens.scss`).css;

/** Text pairs need 4.5:1; control boundaries and focus rings need 3:1. */
const TEXT = 4.5;
const BOUNDARY = 3;

const surfaces = ['surface', 'surface-raised', 'surface-community', 'surface-business'];

const pairs: Array<[foreground: string, background: string, minimum: number]> = [
  ...surfaces.flatMap((s): Array<[string, string, number]> => [
    ['text', s, TEXT],
    ['text-muted', s, TEXT],
  ]),
  ['primary', 'surface', TEXT],
  ['primary', 'surface-raised', TEXT],
  ['danger', 'surface', TEXT],
  ['on-primary', 'primary', TEXT],
  ['on-success', 'success', TEXT],
  ['on-warning', 'warning', TEXT],
  ['on-danger', 'danger', TEXT],
  ['border-strong', 'surface', BOUNDARY],
  ['border-business', 'surface', BOUNDARY],
  ['focus-ring', 'surface', BOUNDARY],
  ['focus-ring', 'surface-raised', BOUNDARY],
];

/** The body of the first block opened after `from`, with nested braces matched. */
function blockAfter(source: string, from: number): string {
  const open = source.indexOf('{', from);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(open + 1, i);
  }
  throw new Error('Unbalanced braces in compiled CSS');
}

function colours(block: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of block.matchAll(/--wi-color-([a-z-]+?):\s*(#[0-9a-f]{6})\b/gi)) {
    found.set(match[1], match[2].toLowerCase());
  }
  return found;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const modes = {
  light: colours(blockAfter(css, css.indexOf(':root'))),
  dark: colours(blockAfter(css, css.indexOf('@media (prefers-color-scheme: dark)'))),
};

describe('design tokens', () => {
  it('define the same colour roles in light and dark mode', () => {
    expect([...modes.dark.keys()].sort()).toEqual([...modes.light.keys()].sort());
    expect(modes.light.size).toBeGreaterThan(10);
  });

  it('use a 4 px spacing base', () => {
    const spacing = [...css.matchAll(/--wi-space-\d+:\s*(\d+)px/g)].map((m) => Number(m[1]));
    expect(spacing.length).toBeGreaterThan(0);
    expect(spacing.every((px) => px % 4 === 0)).toBe(true);
  });

  for (const [mode, palette] of Object.entries(modes)) {
    describe(`${mode} mode`, () => {
      it.each(pairs)('%s on %s meets %d:1', (foreground, background, minimum) => {
        const fg = palette.get(foreground);
        const bg = palette.get(background);
        expect(fg, `--wi-color-${foreground} is missing`).toBeDefined();
        expect(bg, `--wi-color-${background} is missing`).toBeDefined();
        expect(contrast(fg as string, bg as string)).toBeGreaterThanOrEqual(minimum);
      });
    });
  }

  it('map the primary colour onto Ionic', () => {
    expect(css).toMatch(/--ion-color-primary:\s*#0b6b5b/i);
    expect(css).toContain('--ion-background-color: var(--wi-color-surface)');
  });
});
