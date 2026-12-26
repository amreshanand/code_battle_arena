/**
 * Normalizes stdout/expected output for competitive stdin/stdout comparison:
 * - Converts CRLF/CR line endings to LF
 * - Trims trailing horizontal whitespace from every line
 * - Strips trailing blank lines
 */
export function normalizeOutput(raw: string): string {
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const trimmedLines = lines.map((line) => line.replace(/[ \t]+$/g, ''));
  while (
    trimmedLines.length > 0 &&
    trimmedLines[trimmedLines.length - 1] === ''
  ) {
    trimmedLines.pop();
  }
  return trimmedLines.join('\n');
}

export function outputsMatch(actual: string, expected: string): boolean {
  return normalizeOutput(actual) === normalizeOutput(expected);
}
