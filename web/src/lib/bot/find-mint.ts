/**
 * Finds the Solana contract address (CA) a post is about.
 *
 * Order: addresses written in the mention, addresses in the post it replies to (or
 * quotes), then token-page links in those two posts (pump.fun, DexScreener, Birdeye,
 * Solscan, GMGN, Jupiter…). Plain text and links
 * only, so a Telegram bot can use it too.
 */
import { isSolanaAddress } from "../investigate/address";
import { addressInLink } from "../investigate/from-website";

export type Post = {
  id: string;
  authorId: string;
  /** Full text, including what X hides behind "Show more". */
  text: string;
  /** Links in the post, expanded (X shortens every link to t.co in the text). */
  urls: string[];
};

export type Mention = { post: Post; parent: Post | null };

/** Returns the token of a DexScreener pair, or null when there is no such pair. */
export type ResolvePair = (pair: string) => Promise<string | null>;

// A DexScreener link holds a pair address, which must not be mistaken for a token: links
// are taken out of the text first and read on their own.
const URL_IN_TEXT = /(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/\S*/gi;
const ADDRESS = /(?<![A-Za-z0-9])[1-9A-HJ-NP-Za-km-z]{32,44}(?![A-Za-z0-9])/g;

function addressesIn(post: Post): string[] {
  return (post.text.replace(URL_IN_TEXT, " ").match(ADDRESS) ?? []).filter(isSolanaAddress);
}

type TokenLink = { mint: string } | { pair: string };

function tokenLink(raw: string): TokenLink | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.split("/").filter(Boolean);
  if (host === "pump.fun") {
    const mint = path[0] === "coin" ? path[1] : path[0];
    return mint && isSolanaAddress(mint) ? { mint } : null;
  }
  // DexScreener writes the pair in lowercase, so it is not valid base58 at this point.
  if (host === "dexscreener.com" && path[0]?.toLowerCase() === "solana" && /^[A-Za-z0-9]{32,44}$/.test(path[1] ?? "")) {
    return { pair: path[1] };
  }
  if (host === "pump.fun" || host === "dexscreener.com") return null;
  // other token pages: Birdeye, Solscan, GMGN, Jupiter, Raydium, Photon (shared with Investigate from a website)
  const hit = addressInLink(url.toString());
  return hit && isSolanaAddress(hit.address) ? { mint: hit.address } : null;
}

/** True when the link is a token's page (pump.fun, DexScreener, Birdeye, Jupiter swap…). */
export const isTokenLink = (raw: string) => tokenLink(raw) !== null;

function linksIn(post: Post): TokenLink[] {
  return [...post.urls, ...(post.text.match(URL_IN_TEXT) ?? [])].map(tokenLink).filter((l): l is TokenLink => l !== null);
}

/**
 * Possible token addresses, best first and without repeats. Lazy: a link is only looked
 * up when nothing before it turned out to be a token (an address can also be a wallet).
 */
export async function* findMints({ post, parent }: Mention, resolvePair: ResolvePair): AsyncGenerator<string> {
  const seen = new Set<string>();
  const posts = parent ? [post, parent] : [post];
  for (const mint of posts.flatMap(addressesIn)) {
    if (!seen.has(mint)) yield mint;
    seen.add(mint);
  }
  for (const link of posts.flatMap(linksIn)) {
    let mint: string | null;
    if ("mint" in link) mint = link.mint;
    // DexScreener also opens dexscreener.com/solana/<token address>
    else mint = (await resolvePair(link.pair)) ?? (isSolanaAddress(link.pair) ? link.pair : null);
    if (mint && !seen.has(mint)) yield mint;
    if (mint) seen.add(mint);
  }
}

/** Assets that tokens are paired against: in a pair with one, the token is the other side. */
const QUOTES = new Set([
  "So11111111111111111111111111111111111111112", // SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

export const resolveDexscreenerPair: ResolvePair = async (pair) => {
  const res = await fetch(`https://api.dexscreener.com/latest/dex/pairs/solana/${encodeURIComponent(pair)}`, {
    signal: AbortSignal.timeout(15_000),
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error(`DexScreener responded with HTTP ${res.status}`);
  const body = (await res.json()) as { pairs?: { baseToken: { address: string }; quoteToken: { address: string } }[] | null };
  const found = body.pairs?.[0];
  if (!found) return null;
  const [base, quote] = [found.baseToken.address, found.quoteToken.address];
  return QUOTES.has(base) && !QUOTES.has(quote) ? quote : base;
};
