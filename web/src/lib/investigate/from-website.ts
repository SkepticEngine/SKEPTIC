/**
 * Investigate from a website link: find the Solana token a project site points to, so
 * Investigate can run on that token. This only looks for a contract address; it is not
 * Proof of Utility (Verify) and does not judge the site or its product.
 *
 * The page is read once with the same guarded fetcher as Verify (public addresses only,
 * size and time limits, no scripts run). Addresses come from the page's links (DexScreener,
 * pump.fun, Birdeye, Solscan, Jupiter…) and its HTML text; each is checked on-chain to be
 * a token mint. A DexScreener pair address is turned into the pair's token. For each token
 * found, the token's own DexScreener profile is read to see whether it lists this site.
 */
import { links } from "../utility/html";
import { normalizeUrl, safeFetch } from "../utility/http";
import { TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "./mint";
import { rpc } from "./rpc";

export type SiteToken = {
  mint: string;
  name: string | null;
  symbol: string | null;
  /**
   * How it was found: in the pasted link itself ("url": a DexScreener, pump.fun, Birdeye… token
   * or pool link), on the page (a token link, or the page / script text), or, when the
   * page shows none, on DexScreener: a token whose profile lists this site ("profile"), or
   * only a token whose name or symbol is exactly the site's name ("name", the weakest link).
   */
  via: "url" | "link" | "text" | "profile" | "name";
  /** The token's DexScreener profile lists this site (true), lists other sites (false), or has none / unknown (null). */
  linkedBack: boolean | null;
};

/** A token on another chain that matches the site: SKEPTIC cannot investigate it (Solana only). */
export type OtherChainToken = { chain: string; address: string; name: string | null; symbol: string | null; match: "profile" | "name" };

export type SiteLookup =
  | { ok: true; site: string; host: string; tokens: SiteToken[] }
  | { ok: false; reason: "invalid_url" | "unreachable" | "none_found"; message: string; host?: string; others?: OtherChainToken[] };

/** Quote tokens that pages mention for prices or payments; shown only when nothing else is found. */
const QUOTES = new Set([
  "So11111111111111111111111111111111111111112", // wrapped SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

/** getMultipleAccounts takes at most 100 addresses: one RPC call per lookup. */
const MAX_CANDIDATES = 100;
const MAX_TOKENS = 6;
/** Addresses per getMultipleAccounts call. */
const BATCH = 25;
/** Same-site script files read when the HTML itself shows no token (apps that render the CA with scripts). */
const MAX_SCRIPTS = 12;

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** True when the string decodes to exactly 32 bytes, the size of a Solana address. */
export function is32Bytes(s: string): boolean {
  let bytes: number[] = [];
  for (const ch of s) {
    let carry = B58.indexOf(ch);
    if (carry < 0) return false;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let zeros = 0;
  while (s[zeros] === "1") zeros++;
  bytes = bytes.concat(new Array(zeros).fill(0));
  return bytes.length === 32;
}

/** Addresses in a text, those written near "CA", "contract", "mint" or "token" first. */
function rankedAddresses(text: string): string[] {
  const near: string[] = [];
  const rest: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(/[1-9A-HJ-NP-Za-km-z]{32,44}/g)) {
    const a = m[0];
    if (seen.has(a) || !is32Bytes(a)) continue;
    seen.add(a);
    const around = text.slice(Math.max(0, m.index - 120), m.index + a.length + 40);
    (/\b(ca|contract|mint|token address|token)\b/i.test(around) ? near : rest).push(a);
  }
  return [...near, ...rest];
}

export { looksLikeUrl } from "./site-input";

const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "");

/** Pull an address out of a link to a token page, if the link is one. */
export function addressInLink(href: string): { address: string; dexPair: boolean } | null {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  const h = bareHost(u.hostname);
  const path = u.pathname;
  const pick = (s: string | null | undefined) => (s && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) ? s : null);
  const seg = (re: RegExp) => pick(path.match(re)?.[1]);

  if (h === "dexscreener.com") {
    const a = seg(/^\/solana\/([^/?#]+)/i);
    return a ? { address: a, dexPair: true } : null;
  }
  const a =
    (h === "pump.fun" && seg(/^\/(?:coin\/)?([^/?#]+)/)) ||
    (h === "birdeye.so" && seg(/^\/(?:token|solana\/token)\/([^/?#]+)/)) ||
    (h === "solscan.io" && seg(/^\/token\/([^/?#]+)/)) ||
    (h === "gmgn.ai" && seg(/^\/sol\/token\/(?:[^_/]+_)?([^/?#]+)/)) ||
    (h === "jup.ag" && (seg(/^\/(?:tokens|swap\/[^/-]+-)\/?([^/?#]+)/) || pick(u.searchParams.get("buy")) || pick(u.searchParams.get("outputMint")))) ||
    (h === "raydium.io" && pick(u.searchParams.get("outputMint") ?? u.searchParams.get("outputCurrency"))) ||
    (h.endsWith("photon-sol.tinyastro.io") && seg(/\/lp\/([^/?#]+)/)) ||
    null;
  return a ? { address: a, dexPair: false } : null;
}

type ParsedAccount = null | { owner: string; data: { parsed?: { type?: string } } | [string, string] };

/** Which of these addresses are token mints (one RPC call). */
async function mintsAmong(addresses: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  // small batches: a large jsonParsed batch is the request the provider refuses first under load
  for (let i = 0; i < addresses.length; i += BATCH) {
    const batch = addresses.slice(i, i + BATCH);
    const res = await rpc<{ value: ParsedAccount[] }>("getMultipleAccounts", [batch, { encoding: "jsonParsed" }]);
    res.value.forEach((acc, j) => {
      if (!acc || (acc.owner !== TOKEN_PROGRAM && acc.owner !== TOKEN_2022_PROGRAM)) return;
      if (!Array.isArray(acc.data) && acc.data.parsed?.type === "mint") out.add(batch[j]);
    });
  }
  return out;
}

type DexPair = {
  pairAddress?: string;
  baseToken?: { address: string; name?: string; symbol?: string };
  info?: { websites?: { url: string }[] };
};

async function dexJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store", headers: { accept: "application/json" } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** DexScreener pair addresses → the pair's base token. */
async function pairTokens(pairs: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!pairs.length) return out;
  const body = await dexJson<{ pairs?: DexPair[] | null }>(`https://api.dexscreener.com/latest/dex/pairs/solana/${pairs.slice(0, 20).join(",")}`);
  for (const p of body?.pairs ?? []) if (p.pairAddress && p.baseToken?.address) out.set(p.pairAddress, p.baseToken.address);
  return out;
}

/** Candidates → token mints, in the same order; DexScreener pool links become their token. */
async function resolve(order: { address: string; via: SiteToken["via"] }[], dexPairs: string[]) {
  const mints = await mintsAmong(order.map((o) => o.address));
  const pools = await pairTokens(dexPairs.filter((p) => !mints.has(p)));
  const found: { mint: string; via: SiteToken["via"] }[] = [];
  const kept = new Set<string>();
  for (const o of order) {
    const mint = mints.has(o.address) ? o.address : pools.get(o.address);
    if (!mint || kept.has(mint)) continue;
    kept.add(mint);
    found.push({ mint, via: o.via });
  }
  return found;
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** "nine2five.studio" → "nine2five", "app.foo.xyz" → "foo". */
export function siteName(host: string): string {
  const parts = host.split(".");
  return norm(parts.length >= 2 ? parts[parts.length - 2] : parts[0]);
}

const hostOf = (u: string) => {
  try {
    return bareHost(new URL(u).hostname);
  } catch {
    return "";
  }
};
const sameSite = (a: string, host: string) => !!a && (a === host || a.endsWith(`.${host}`) || host.endsWith(`.${a}`));

type SearchPair = DexPair & { chainId?: string };

/** Extra DexScreener searches, from the site's own X and Telegram links. */
const MAX_HANDLES = 2;
const NOT_HANDLES = new Set(["share", "intent", "home", "i", "search", "hashtag", "joinchat", "s", "addstickers", "login", "explore"]);

/**
 * The X and Telegram account names a page links to ("x.com/evrynth" → "evrynth"). A token's
 * name can differ from its site (Evrynth for everynth.org) while its profile lists both.
 */
export function socialHandles(hrefs: string[]): string[] {
  const out: string[] = [];
  for (const href of hrefs) {
    let u: URL;
    try {
      u = new URL(href);
    } catch {
      continue;
    }
    const host = bareHost(u.hostname);
    if (host !== "x.com" && host !== "twitter.com" && host !== "t.me") continue;
    const name = u.pathname.split("/")[1]?.toLowerCase() ?? "";
    if (!/^[a-z0-9_]{3,32}$/.test(name) || NOT_HANDLES.has(name) || out.includes(name)) continue;
    out.push(name);
  }
  return out;
}

/**
 * When the page shows no token: DexScreener tokens whose profile lists this site, or whose
 * name or symbol is exactly the site's name. Solana tokens can be investigated; others are
 * reported so the user knows why not.
 */
async function tokensListingSite(host: string, handles: string[] = []): Promise<{ solana: SiteToken[]; others: OtherChainToken[] }> {
  const label = siteName(host);
  // the site's name, then its X / Telegram names (for those only a profile listing the site counts)
  const queries = [...new Set([label, ...handles.slice(0, MAX_HANDLES)])].filter((q) => q.length >= 3);
  if (!queries.length) return { solana: [], others: [] };
  const searches = await Promise.all(
    queries.map((q) => dexJson<{ pairs?: SearchPair[] | null }>(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`)),
  );
  const byToken = new Map<string, { chain: string; address: string; name: string | null; symbol: string | null }>();
  // 30 tokens in all, shared between the searches so a common site name cannot crowd out the rest
  const perSearch = Math.floor(30 / searches.length);
  for (const r of searches) {
    let added = 0;
    for (const p of r?.pairs ?? []) {
      const a = p.baseToken?.address;
      if (!a || !p.chainId) continue;
      const key = `${p.chainId}:${a}`;
      if (byToken.has(key)) continue;
      byToken.set(key, { chain: p.chainId, address: a, name: p.baseToken?.name ?? null, symbol: p.baseToken?.symbol ?? null });
      if (++added >= perSearch) break;
    }
  }
  // profiles (websites) per chain: the search result often leaves them out
  const chains = new Map<string, string[]>();
  for (const t of byToken.values()) chains.set(t.chain, [...(chains.get(t.chain) ?? []), t.address]);
  const sitesOf = new Map<string, string[]>();
  await Promise.all(
    [...chains].slice(0, 4).map(async ([chain, addresses]) => {
      const pairs = (await dexJson<DexPair[]>(`https://api.dexscreener.com/tokens/v1/${chain}/${addresses.slice(0, 30).join(",")}`)) ?? [];
      for (const p of pairs) {
        const a = p.baseToken?.address;
        if (!a) continue;
        const key = `${chain}:${a}`;
        sitesOf.set(key, [...(sitesOf.get(key) ?? []), ...(p.info?.websites ?? []).map((w) => hostOf(w.url)).filter(Boolean)]);
      }
    }),
  );

  const solana: SiteToken[] = [];
  const others: OtherChainToken[] = [];
  for (const [key, t] of byToken) {
    const sites = sitesOf.get(key) ?? [];
    const match = sites.some((s) => sameSite(s, host)) ? "profile" : norm(t.name) === label || norm(t.symbol) === label ? "name" : null;
    if (!match) continue;
    if (t.chain === "solana") {
      solana.push({ mint: t.address, name: t.name, symbol: t.symbol, via: match, linkedBack: match === "profile" ? true : sites.length ? false : null });
    } else {
      others.push({ chain: t.chain, address: t.address, name: t.name, symbol: t.symbol, match });
    }
  }
  const rank = (m: string) => (m === "profile" ? 0 : 1);
  solana.sort((a, b) => rank(a.via) - rank(b.via));
  others.sort((a, b) => rank(a.match) - rank(b.match));
  return { solana: solana.slice(0, MAX_TOKENS), others: others.slice(0, 3) };
}

const chainName = (c: string) => c.charAt(0).toUpperCase() + c.slice(1);

/** "…; a token named NINE2FIVE ($925) is on Elysium …" for the not-found message. */
function otherChainNote(host: string, others: OtherChainToken[]): string {
  const t = others[0];
  if (!t) return "";
  const what = `${t.name ?? "a token"}${t.symbol ? ` ($${t.symbol})` : ""}`;
  const how = t.match === "profile" ? "its DexScreener profile lists this site" : "it has the same name as the site, which alone does not prove it is this project's token";
  return ` A token named ${what} is on ${chainName(t.chain)} (${how}). SKEPTIC investigates Solana tokens only.`;
}

/**
 * Trading terminals, explorers and launchpads: their pages show many tokens (their own,
 * trending lists), so the token is read from the link itself, never from the page.
 */
const TOKEN_SITES = [
  "dexscreener.com",
  "pump.fun",
  "birdeye.so",
  "solscan.io",
  "gmgn.ai",
  "jup.ag",
  "raydium.io",
  "geckoterminal.com",
  "dextools.io",
  "photon-sol.tinyastro.io",
  "bullx.io",
  "axiom.trade",
  "solana.fm",
  "explorer.solana.com",
  "orb.helius.dev",
  "meteora.ag",
  "letsbonk.fun",
  "bonk.fun",
  "moonshot.com",
  "believe.app",
  "coingecko.com",
  "coinmarketcap.com",
  "defined.fi",
  "padre.gg",
  "trojan.com",
  "bonkbot.io",
];
const isTokenSite = (host: string) => TOKEN_SITES.some((s) => host === s || host.endsWith(`.${s}`));
/** Of those, projects with a token of their own: a link without an address is read as their website. */
const OWN_TOKEN_SITES = ["jup.ag", "raydium.io", "meteora.ag", "letsbonk.fun", "bonk.fun", "moonshot.com", "believe.app", "trojan.com", "bonkbot.io", "pump.fun"];
const hasOwnToken = (host: string) => OWN_TOKEN_SITES.some((s) => host === s || host.endsWith(`.${s}`));

/** Every 32-byte base58 string in a link's path and query, in order ("gmgn.ai/sol/token/abc_<mint>" too). */
export function addressesInUrl(url: URL): string[] {
  const parts = [...url.pathname.split(/[/_\-.]/), ...[...url.searchParams.values()].flatMap((v) => v.split(/[/_\-.,]/))];
  return [...new Set(parts.filter((p) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(p) && is32Bytes(p)))];
}

/** A link that carries an address: the token itself, or a pool whose token DexScreener knows. */
async function tokenFromLink(url: URL): Promise<SiteToken | null> {
  const candidates = addressesInUrl(url);
  if (!candidates.length) return null;
  const mints = await mintsAmong(candidates);
  let mint = candidates.find((c) => mints.has(c) && !QUOTES.has(c)) ?? candidates.find((c) => mints.has(c));
  if (!mint) {
    // a pool / pair address (DexScreener, GeckoTerminal, Birdeye, Axiom…): its token
    const pools = await pairTokens(candidates);
    mint = candidates.map((c) => pools.get(c)).find((m): m is string => !!m);
  }
  if (!mint) return null;
  const pairs = (await dexJson<DexPair[]>(`https://api.dexscreener.com/tokens/v1/solana/${mint}`)) ?? [];
  const base = pairs.find((p) => p.baseToken?.address === mint)?.baseToken;
  return { mint, name: base?.name ?? null, symbol: base?.symbol ?? null, via: "url", linkedBack: null };
}

type SocialPair = DexPair & { chainId?: string; info?: DexPair["info"] & { socials?: { type?: string; url: string }[] } };

/**
 * An X or Telegram account link: tokens whose DexScreener profile lists that account, found by
 * searching its name; and for a public Telegram channel, contract addresses in its recent posts.
 */
async function tokensForAccount(handle: string): Promise<SiteToken[]> {
  const out: SiteToken[] = [];
  const search = await dexJson<{ pairs?: SocialPair[] | null }>(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(handle)}`);
  const mints = [...new Set((search?.pairs ?? []).filter((p) => p.chainId === "solana").map((p) => p.baseToken?.address).filter((a): a is string => !!a))].slice(0, 30);
  if (mints.length) {
    const pairs = (await dexJson<SocialPair[]>(`https://api.dexscreener.com/tokens/v1/solana/${mints.join(",")}`)) ?? [];
    for (const mint of mints) {
      const mine = pairs.filter((p) => p.baseToken?.address === mint);
      const listed = mine.some((p) => (p.info?.socials ?? []).some((s) => socialHandles([s.url]).includes(handle)));
      if (listed) out.push({ mint, name: mine[0]?.baseToken?.name ?? null, symbol: mine[0]?.baseToken?.symbol ?? null, via: "profile", linkedBack: true });
    }
  }
  return out.slice(0, MAX_TOKENS);
}

/** A public Telegram channel's recent posts (t.me/s/<name>): contract addresses written in them. */
async function tokensInTelegramPosts(name: string): Promise<SiteToken[]> {
  const page = await safeFetch(`https://t.me/s/${name}`);
  if (!page.ok || !/tgme_widget_message/.test(page.body)) return [];
  const found = await resolve(rankedAddresses(page.body).slice(0, MAX_CANDIDATES).map((address) => ({ address, via: "text" as const })), []);
  const chosen = found.filter((f) => !QUOTES.has(f.mint)).slice(0, MAX_TOKENS);
  if (!chosen.length) return [];
  const pairs = (await dexJson<DexPair[]>(`https://api.dexscreener.com/tokens/v1/solana/${chosen.map((c) => c.mint).join(",")}`)) ?? [];
  return chosen.map(({ mint }) => {
    const base = pairs.find((p) => p.baseToken?.address === mint)?.baseToken;
    return { mint, name: base?.name ?? null, symbol: base?.symbol ?? null, via: "text" as const, linkedBack: null };
  });
}

export async function findTokensOnSite(raw: string): Promise<SiteLookup> {
  const url = normalizeUrl(raw);
  if (!url) return { ok: false, reason: "invalid_url", message: "That is not a valid website address." };
  const parsed = new URL(url);
  const host = bareHost(parsed.hostname);

  // a link to a token page: the token is in the link
  if (isTokenSite(host)) {
    const token = await tokenFromLink(parsed);
    if (token) return { ok: true, site: url, host, tokens: [token] };
    // "jup.ag", "raydium.io": the project's own site; its page and DexScreener profile name its token
    if (hasOwnToken(host) && addressesInUrl(parsed).length === 0) return findOnWebsite(url, host);
    return {
      ok: false,
      reason: "none_found",
      host,
      message: `This ${host} link does not contain a Solana token or pool address. Open the token's own page there and copy that link, or paste the contract address.`,
    };
  }

  // an X or Telegram account: tokens whose DexScreener profile lists it
  if (host === "x.com" || host === "twitter.com" || host === "t.me") {
    const [handle] = socialHandles([url]);
    if (!handle) {
      return { ok: false, reason: "none_found", host, message: "Paste a link to the project's X or Telegram account, its website, or the contract address." };
    }
    const tokens = [...(host === "t.me" ? await tokensInTelegramPosts(handle) : []), ...(await tokensForAccount(handle))];
    const unique = tokens.filter((t, i) => tokens.findIndex((u) => u.mint === t.mint) === i).slice(0, MAX_TOKENS);
    if (unique.length) return { ok: true, site: url, host, tokens: unique };
    return {
      ok: false,
      reason: "none_found",
      host,
      message: `No Solana token was found for @${handle}: no token's DexScreener profile lists this account${host === "t.me" ? " and its public posts show no contract address" : ""}. Posts on X cannot be read; paste the contract address or the project's website.`,
    };
  }

  return findOnWebsite(url, host);
}

/** A project website: its page, its own scripts, then DexScreener profiles that list it. */
async function findOnWebsite(url: string, host: string): Promise<SiteLookup> {
  const page = await safeFetch(url);
  if (!page.ok) {
    if (page.kind === "invalid_url" || page.kind === "blocked_target") {
      return { ok: false, reason: "invalid_url", host, message: "That address cannot be opened." };
    }
    // the site refused or failed: its token may still be listed with this site on DexScreener
    const listed = await tokensListingSite(host);
    if (listed.solana.length) return { ok: true, site: url, host, tokens: listed.solana };
    return {
      ok: false,
      reason: "unreachable",
      host,
      others: listed.others,
      message: `${host} could not be opened (${page.kind === "http" ? `HTTP ${page.status}` : page.kind.replace(/_/g, " ")}).${otherChainNote(host, listed.others)}`,
    };
  }

  // Candidates, in order of how clearly they are a token: token-page links first, then the page text.
  const order: { address: string; via: SiteToken["via"] }[] = [];
  const seen = new Set<string>();
  const dexPairs: string[] = [];
  const add = (address: string, via: SiteToken["via"]) => {
    if (seen.has(address) || order.length >= MAX_CANDIDATES || !is32Bytes(address)) return;
    seen.add(address);
    order.push({ address, via });
  };
  const pageLinks = links(page.body, page.url);
  for (const l of pageLinks) {
    const hit = addressInLink(l.href);
    if (!hit) continue;
    if (hit.dexPair) dexPairs.push(hit.address);
    add(hit.address, "link");
  }
  for (const c of rankedAddresses(page.body)) add(c, "text");

  let found = await resolve(order, dexPairs);
  if (!found.some((f) => !QUOTES.has(f.mint))) {
    // nothing in the HTML: the site may render its CA with scripts; read its own script files
    const scripts = [...page.body.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)]
      .map((m) => {
        try {
          return new URL(m[1].replace(/&amp;/g, "&"), page.url);
        } catch {
          return null;
        }
      })
      .filter((u): u is URL => !!u && bareHost(u.hostname) === bareHost(new URL(page.url).hostname))
      .slice(0, MAX_SCRIPTS);
    const bodies = await Promise.all(scripts.map((u) => safeFetch(u.toString(), { accept: "*/*" }).then((r) => (r.ok ? r.body : ""))));
    const fromScripts: { address: string; via: SiteToken["via"] }[] = [];
    const again = new Set(order.map((o) => o.address));
    for (const a of bodies.flatMap(rankedAddresses)) {
      if (again.has(a) || fromScripts.length >= MAX_CANDIDATES) continue;
      again.add(a);
      fromScripts.push({ address: a, via: "text" });
    }
    found = found.concat(await resolve(fromScripts, []));
  }
  const own = found.filter((f) => !QUOTES.has(f.mint));
  const chosen = (own.length ? own : found).slice(0, MAX_TOKENS);
  if (!chosen.length) {
    // the page shows no token: look for one whose DexScreener profile lists this site
    const listed = await tokensListingSite(host, socialHandles(pageLinks.map((l) => l.href)));
    if (listed.solana.length) return { ok: true, site: page.url, host, tokens: listed.solana };
    return {
      ok: false,
      reason: "none_found",
      host,
      others: listed.others,
      message: listed.others.length
        ? `${host} shows no Solana token.${otherChainNote(host, listed.others)}`
        : `No Solana token was found on ${host} or linked to it on DexScreener. If the project has a token, paste its contract address.`,
    };
  }

  // Names, and whether each token's own profile lists this site.
  const pairs = (await dexJson<DexPair[]>(`https://api.dexscreener.com/tokens/v1/solana/${chosen.map((c) => c.mint).join(",")}`)) ?? [];
  const tokens: SiteToken[] = chosen.map(({ mint, via }) => {
    const mine = pairs.filter((p) => p.baseToken?.address === mint);
    const base = mine[0]?.baseToken;
    const sites = mine.flatMap((p) => p.info?.websites ?? []).map((w) => {
      try {
        return bareHost(new URL(w.url).hostname);
      } catch {
        return "";
      }
    });
    const linkedBack = sites.filter(Boolean).length ? sites.some((s) => s === host || s.endsWith(`.${host}`) || host.endsWith(`.${s}`)) : null;
    return { mint, name: base?.name ?? null, symbol: base?.symbol ?? null, via, linkedBack };
  });
  // the token whose profile points back to this site first
  tokens.sort((a, b) => Number(b.linkedBack === true) - Number(a.linkedBack === true));
  return { ok: true, site: page.url, host, tokens };
}
