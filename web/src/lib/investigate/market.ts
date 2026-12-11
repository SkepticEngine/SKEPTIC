/**
 * DEX liquidity and market data from DexScreener's public API (no key needed).
 * token-pairs returns every pool for the token (up to 30); tokens/v1 returns only one.
 */
import { DEX_POOL_CAP } from "./liquidity";
import { selectPools } from "./pool-price";
import type { LiquidityData, Pair, TokenLink, TradesData } from "./types";

type DexPair = {
  dexId: string;
  url: string;
  pairAddress: string;
  baseToken: { address: string; symbol: string; name: string };
  quoteToken: { address: string; symbol: string };
  priceUsd?: string;
  liquidity?: { usd?: number };
  fdv?: number;
  marketCap?: number;
  volume?: { h24?: number; h6?: number; h1?: number; m5?: number };
  txns?: Partial<Record<"h24" | "h6" | "h1" | "m5", { buys?: number; sells?: number }>>;
  pairCreatedAt?: number;
  info?: { imageUrl?: string; websites?: { url: string; label?: string }[]; socials?: { type?: string; url: string }[] };
};

const SOCIAL: Record<string, TokenLink["kind"]> = { twitter: "x", x: "x", telegram: "telegram", discord: "discord" };
const KIND_LABEL: Record<TokenLink["kind"], string> = { website: "Website", docs: "Docs", x: "X", telegram: "Telegram", discord: "Discord", other: "Link" };

/** A DexScreener profile's websites and socials as links (https only, each URL once). */
export function profileLinks(info: DexPair["info"] | undefined): TokenLink[] {
  const out: TokenLink[] = [];
  const add = (kind: TokenLink["kind"], url: string) => {
    if (!url.toLowerCase().startsWith("https://") || out.some((l) => l.url === url) || out.length >= 8) return;
    out.push({ kind, label: KIND_LABEL[kind], url });
  };
  for (const w of info?.websites ?? []) {
    const docs = /doc|gitbook|whitepaper|litepaper/i.test(`${w.label ?? ""} ${w.url}`);
    add(docs ? "docs" : "website", w.url);
  }
  for (const s of info?.socials ?? []) add(SOCIAL[(s.type ?? "").toLowerCase()] ?? "other", s.url);
  return out;
}

type Window = "h24" | "h6" | "h1";
const WINDOWS: Window[] = ["h24", "h6", "h1"];

/** Sums DexScreener's per-pool trade counters across every pool for the token. */
function tradeWindows(pairs: DexPair[], listed: number): TradesData | null {
  const withTxns = pairs.filter((p) => p.txns);
  if (withTxns.length === 0) return null;
  const sum = (w: Window) => ({
    buys: withTxns.reduce((s, p) => s + (p.txns?.[w]?.buys ?? 0), 0),
    sells: withTxns.reduce((s, p) => s + (p.txns?.[w]?.sells ?? 0), 0),
    volumeUsd: Math.round(withTxns.reduce((s, p) => s + (p.volume?.[w] ?? 0), 0)),
  });
  const busiest = [...withTxns].sort(
    (a, b) => (b.txns?.h24?.buys ?? 0) + (b.txns?.h24?.sells ?? 0) - ((a.txns?.h24?.buys ?? 0) + (a.txns?.h24?.sells ?? 0)),
  )[0];
  return {
    pairsCounted: withTxns.length,
    poolsListFull: listed >= DEX_POOL_CAP,
    windows: Object.fromEntries(WINDOWS.map((w) => [w, sum(w)])) as TradesData["windows"],
    busiestPair: { dex: busiest.dexId, url: busiest.url },
  };
}

export type MarketResult = Omit<LiquidityData, "bondingCurve"> & {
  name: string | null;
  symbol: string | null;
  /** Token logo listed on DexScreener, when there is one. */
  imageUrl: string | null;
  /** Website, docs and social links from the token's DexScreener profile (https only). */
  links: TokenLink[];
  /** DexScreener trade counters, null when no pool reports them. */
  trades: TradesData | null;
};

/**
 * `chain` is DexScreener's chain id: "solana" (default), or "base", "bsc", "ethereum" for an
 * EVM token, whose address is then compared in lowercase (pass `mint` in lowercase).
 */
export async function fetchMarket(mint: string, chain = "solana"): Promise<MarketResult> {
  const res = await fetch(`https://api.dexscreener.com/token-pairs/v1/${chain}/${mint}`, {
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error(`DexScreener responded with HTTP ${res.status}`);
  const raw = ((await res.json()) as DexPair[] | null) ?? [];
  // EVM addresses come checksummed (mixed case): compare them in lowercase
  const lower = <T extends { address: string }>(t: T): T => ({ ...t, address: t.address.toLowerCase() });
  const pairs = chain === "solana" ? raw : raw.map((p) => ({ ...p, baseToken: lower(p.baseToken), quoteToken: lower(p.quoteToken) }));

  const listed = pairs
    .filter((p) => p.baseToken.address === mint || p.quoteToken.address === mint)
    .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));

  // Pools priced far from the market would otherwise win on (made-up) liquidity.
  const { pools: relevant, main, mispriced } = selectPools(mint, listed);

  const top = relevant[0];
  const asBase = main ?? relevant.find((p) => p.baseToken.address === mint);
  const created = listed.map((p) => p.pairCreatedAt).filter((t): t is number => typeof t === "number");

  const toPair = (p: DexPair): Pair => ({
    dex: p.dexId,
    pairAddress: p.pairAddress,
    url: p.url,
    quoteSymbol: p.baseToken.address === mint ? p.quoteToken.symbol : p.baseToken.symbol,
    liquidityUsd: p.liquidity?.usd ?? null,
    createdAt: p.pairCreatedAt ? new Date(p.pairCreatedAt).toISOString() : null,
    // EVM only (the trade simulation needs the pool's other token); Solana reports stay as they were
    ...(chain === "solana" ? {} : { quoteAddress: p.baseToken.address === mint ? p.quoteToken.address : p.baseToken.address }),
  });

  return {
    name: asBase?.baseToken.name ?? null,
    symbol: asBase?.baseToken.symbol ?? null,
    imageUrl: relevant.map((p) => p.info?.imageUrl).find((u): u is string => typeof u === "string" && u.startsWith("https://")) ?? null,
    links: profileLinks(relevant.find((p) => p.info?.websites?.length || p.info?.socials?.length)?.info),
    pairCount: listed.length,
    mispricedPairCount: mispriced,
    pricedPairCount: relevant.filter((p) => (p.liquidity?.usd ?? 0) > 0).length,
    totalLiquidityUsd: Math.round(relevant.reduce((s, p) => s + (p.liquidity?.usd ?? 0), 0)),
    priceUsd: asBase?.priceUsd ? Number(asBase.priceUsd) : null,
    fdvUsd: asBase?.fdv ?? null,
    marketCapUsd: asBase?.marketCap ?? null,
    volume24hUsd: top ? relevant.reduce((s, p) => s + (p.volume?.h24 ?? 0), 0) : null,
    earliestPairAt: created.length ? new Date(Math.min(...created)).toISOString() : null,
    pairs: relevant.slice(0, 5).map(toPair),
    trades: tradeWindows(relevant, listed.length),
  };
}
