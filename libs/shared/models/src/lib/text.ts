/** Text tidying shared by the input schemas. Not exported from the package. */

/** One line: trimmed, runs of spaces collapsed. */
export function oneLine(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** Paragraphs kept: spaces collapsed within lines, at most one blank line in a row. */
export function paragraphs(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
