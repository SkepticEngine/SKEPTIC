/**
 * Finds the Solana contract address (CA) a post is about.
 *
 * Investigate takes a CA only: addresses written in the mention, then in the post it
 * replies to (or quotes). Token-page links (pump.fun, DexScreener, Birdeye, Solscan, GMGN,
 * Jupiter…) are not read for Investigate; Verify still reads its token from one
 * (`mintInLink`). Plain text and links only, so a Telegram bot can use it too.
 */
import { isSolanaAddress } from "../investigate/address";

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
// are taken out of the text first.
const URL_IN_TEXT = /(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/\S*/gi;
const ADDRESS = /(?<![A-Za-z0-9])[1-9A-HJ-NP-Za-km-z]{32,44}(?![A-Za-z0-9])/g;

function addressesIn(post: Post): string[] {
  return (post.text.replace(URL_IN_TEXT, " ").match(ADDRESS) ?? []).filter(isSolanaAddress);
}

/** Possible token addresses written in the mention, then in the post it answers: best first, without repeats. */
export function findMints({ post, parent }: Mention): string[] {
  return [...new Set((parent ? [post, parent] : [post]).flatMap(addressesIn))];
}

const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "");

/** An address read from a token page link on Birdeye, Solscan, GMGN, Jupiter, Raydium or Photon. */
function addressInLink(u: URL): string | null {
  const h = bareHost(u.hostname);
  const path = u.pathname;
  const pick = (s: string | null | undefined) => (s && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) ? s : null);
  const seg = (re: RegExp) => pick(path.match(re)?.[1]);
  return (
    (h === "birdeye.so" && seg(/^\/(?:token|solana\/token)\/([^/?#]+)/)) ||
    (h === "solscan.io" && seg(/^\/token\/([^/?#]+)/)) ||
    (h === "gmgn.ai" && seg(/^\/sol\/token\/(?:[^_/]+_)?([^/?#]+)/)) ||
    (h === "jup.ag" && (seg(/^\/(?:tokens|swap\/[^/-]+-)\/?([^/?#]+)/) || pick(u.searchParams.get("buy")) || pick(u.searchParams.get("outputMint")))) ||
    (h === "raydium.io" && pick(u.searchParams.get("outputMint") ?? u.searchParams.get("outputCurrency"))) ||
    (h.endsWith("photon-sol.tinyastro.io") && seg(/\/lp\/([^/?#]+)/)) ||
    null
  );
}

type TokenLink = { mint: string } | { pair: string };

function tokenLink(raw: string): TokenLink | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = bareHost(url.hostname);
  const path = url.pathname.split("/").filter(Boolean);
  if (host === "pump.fun") {
    const mint = path[0] === "coin" ? path[1] : path[0];
    return mint && isSolanaAddress(mint) ? { mint } : null;
  }
  // DexScreener writes the pair in lowercase, so it is not valid base58 at this point.
  if (host === "dexscreener.com" && path[0]?.toLowerCase() === "solana" && /^[A-Za-z0-9]{32,44}$/.test(path[1] ?? "")) {
    return { pair: path[1] };
  }
  if (host === "dexscreener.com") return null;
  const hit = addressInLink(url);
  return hit && isSolanaAddress(hit) ? { mint: hit } : null;
}

/** True when the link is a token's page (pump.fun, DexScreener, Birdeye, Jupiter swap…). */
export const isTokenLink = (raw: string) => tokenLink(raw) !== null;

/** The token a token-page link shows (for Verify), or null when the link is not one. */
export async function mintInLink(raw: string, resolvePair: ResolvePair): Promise<string | null> {
  const link = tokenLink(raw);
  if (!link) return null;
  if ("mint" in link) return link.mint;
  // DexScreener also opens dexscreener.com/solana/<token address>
  return (await resolvePair(link.pair)) ?? (isSolanaAddress(link.pair) ? link.pair : null);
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
