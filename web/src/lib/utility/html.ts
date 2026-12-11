/** Tiny dependency-free HTML reading: title, meta, links and visible text. No DOM, no scripts. */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k in ENTITIES) return ENTITIES[k];
    if (k.startsWith("#x")) return String.fromCodePoint(parseInt(k.slice(2), 16) || 32);
    if (k.startsWith("#")) return String.fromCodePoint(parseInt(k.slice(1), 10) || 32);
    return m;
  });
}

export function title(html: string): string | null {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const t = m ? decodeEntities(m[1]).replace(/\s+/g, " ").trim() : "";
  return t || null;
}

export function meta(html: string, name: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*>`, "i");
  const tag = html.match(re)?.[0];
  const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
  return content ? decodeEntities(content).trim() || null : null;
}

export type Link = { href: string; text: string };

/** Absolute http(s) links from <a href>, with their visible text. */
export function links(html: string, base: string): Link[] {
  const out: Link[] = [];
  const seen = new Set<string>();
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < 400) {
    const href = m[1].match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href || /^(javascript|mailto|tel|data):/i.test(href) || href.startsWith("#")) continue;
    let abs: string;
    try {
      const u = new URL(decodeEntities(href), base);
      if (u.protocol !== "http:" && u.protocol !== "https:") continue;
      u.hash = "";
      abs = u.toString();
    } catch {
      continue;
    }
    const aria = m[1].match(/aria-label\s*=\s*["']([^"']+)["']/i)?.[1] ?? "";
    const text = (visibleText(m[2]) || aria).slice(0, 80);
    const key = `${abs}|${text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ href: abs, text });
  }
  return out;
}

/**
 * URLs the site declares about itself in JSON-LD structured data (for example an
 * Organization's "sameAs" list). Only these script blocks are read: a JavaScript
 * bundle also contains URLs of the libraries it uses, which say nothing about the project.
 */
export function jsonLdUrls(html: string): string[] {
  const out = new Set<string>();
  const re = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    for (const u of m[1].match(/https?:\/\/[^\s"'<>\\]+/g) ?? []) out.add(u.replace(/[),.;]+$/, ""));
  }
  return [...out];
}

/** Text a reader would see: scripts, styles and tags removed. */
export function visibleText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** Count of <script> tags: a client-rendered app shows many scripts and little text. */
export function scriptCount(html: string): number {
  return (html.match(/<script\b/gi) ?? []).length;
}

/** Base58 strings that could be Solana addresses, as written on the page. */
export function base58Candidates(text: string): string[] {
  const found = text.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g) ?? [];
  return [...new Set(found)];
}
