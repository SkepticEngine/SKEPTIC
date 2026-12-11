/** Safe to import in the browser: tells a website link apart from a contract address. */

/** "jup.ag", "https://x.y/z": something to read as a website, not a CA. */
export function looksLikeUrl(input: string): boolean {
  const v = input.trim();
  if (!v || /\s/.test(v)) return false;
  if (/^https?:\/\//i.test(v)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(v);
}
