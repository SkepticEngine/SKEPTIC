/**
 * Batched market data from DexScreener: /tokens/v1/solana/<up to 30 mints>
 * returns the pools of 30 tokens in one request (no key, 300 req/min), so a
 * feed refresh costs a handful of requests instead of one per token.
 * The result is shaped like the Investigate engine's LiquidityData so its
 * liquidity and age findings can be reused unchanged.
 */
import { selectPools } from "../investigate/pool-price";
import type { LiquidityData, Pair } from "../investigate/types";
import { toProjectLinks } from "./sources";
import type { MarketActivity, ProjectLink } from "./types";

const BATCH = 30;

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
  volume?: { m5?: number; h1?: number; h24?: number };
  txns?: { h1?: { buys: number; sells: number }; h24?: { buys: number; sells: number } };
  priceChange?: { h1?: number; h24?: number };
  pairCreatedAt?: number;
  info?: { imageUrl?: string; websites?: { label?: string; url: string }[]; socials?: { type?: string; url: string }[] };
};

export type TokenMarket = {
  name: string | null;
  symbol: string | null;
  icon: string | null;
  /** Without the bonding curve: that is read on-chain separately. */
  liquidity: Omit<LiquidityData, "bondingCurve">;
  activity: MarketActivity;
  links: ProjectLink[];
  /** True when DexScreener lists a pump.fun curve pair for this token. */
  hasPumpCurvePair: boolean;
  /** Quote token of that curve pair ("SOL", or e.g. "PUMP" for PUMP-quoted curves). */
  pumpCurveQuote: string | null;
};

const sum = (pairs: DexPair[], pick: (p: DexPair) => number | undefined): number | null => {
  const vals = pairs.map(pick).filter((v): v is number => typeof v === "number");
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
};

function summarize(mint: string, pairs: DexPair[]): TokenMarket {
  const listed = pairs.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
  const { pools: relevant, main, mispriced } = selectPools(mint, listed);
  const asBase = main ?? relevant.find((p) => p.baseToken.address === mint);
  const created = listed.map((p) => p.pairCreatedAt).filter((t): t is number => typeof t === "number");

  const toPair = (p: DexPair): Pair => ({
    dex: p.dexId,
    pairAddress: p.pairAddress,
    url: p.url,
    quoteSymbol: p.baseToken.address === mint ? p.quoteToken.symbol : p.baseToken.symbol,
    liquidityUsd: p.liquidity?.usd ?? null,
    createdAt: p.pairCreatedAt ? new Date(p.pairCreatedAt).toISOString() : null,
  });

  const txns = (k: "h1" | "h24") => {
    const t = relevant.map((p) => p.txns?.[k]).filter((x): x is { buys: number; sells: number } => !!x);
    return t.length ? { buys: t.reduce((s, x) => s + x.buys, 0), sells: t.reduce((s, x) => s + x.sells, 0) } : null;
  };

  const info = asBase?.info;
  const links = [
    ...toProjectLinks(info?.websites?.map((w) => ({ type: "website", label: w.label, url: w.url }))),
    ...toProjectLinks(info?.socials),
  ];

  return {
    name: asBase?.baseToken.name ?? null,
    symbol: asBase?.baseToken.symbol ?? null,
    icon: info?.imageUrl ?? null,
    liquidity: {
      pairCount: listed.length,
      mispricedPairCount: mispriced,
      pricedPairCount: relevant.filter((p) => (p.liquidity?.usd ?? 0) > 0).length,
      totalLiquidityUsd: Math.round(relevant.reduce((s, p) => s + (p.liquidity?.usd ?? 0), 0)),
      priceUsd: asBase?.priceUsd ? Number(asBase.priceUsd) : null,
      fdvUsd: asBase?.fdv ?? null,
      marketCapUsd: asBase?.marketCap ?? null,
      volume24hUsd: sum(relevant, (p) => p.volume?.h24),
      earliestPairAt: created.length ? new Date(Math.min(...created)).toISOString() : null,
      pairs: relevant.slice(0, 5).map(toPair),
    },
    activity: {
      priceUsd: asBase?.priceUsd ? Number(asBase.priceUsd) : null,
      marketCapUsd: asBase?.marketCap ?? null,
      fdvUsd: asBase?.fdv ?? null,
      volume: { m5: sum(relevant, (p) => p.volume?.m5), h1: sum(relevant, (p) => p.volume?.h1), h24: sum(relevant, (p) => p.volume?.h24) },
      txns: { h1: txns("h1"), h24: txns("h24") },
      // Price change is per pool; report the token's main pool.
      priceChangePct: { h1: asBase?.priceChange?.h1 ?? null, h24: asBase?.priceChange?.h24 ?? null },
    },
    links,
    hasPumpCurvePair: relevant.some((p) => p.dexId === "pumpfun"),
    pumpCurveQuote: (() => {
      const c = relevant.find((p) => p.dexId === "pumpfun");
      return c ? (c.baseToken.address === mint ? c.quoteToken.symbol : c.baseToken.symbol) : null;
    })(),
  };
}

/**
 * Market data for many mints. A mint missing from the map had no pools on
 * DexScreener; a rejected batch is reported in `errors` for its mints.
 */
export async function fetchMarkets(mints: string[]): Promise<{ markets: Map<string, TokenMarket>; failed: Map<string, string> }> {
  const markets = new Map<string, TokenMarket>();
  const failed = new Map<string, string>();

  const batches: string[][] = [];
  for (let i = 0; i < mints.length; i += BATCH) batches.push(mints.slice(i, i + BATCH));

  await Promise.all(
    batches.map(async (batch) => {
      try {
        const res = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${batch.join(",")}`, {
          signal: AbortSignal.timeout(15_000),
          cache: "no-store",
          headers: { accept: "application/json" },
        });
        if (!res.ok) throw new Error(`DexScreener responded with HTTP ${res.status}`);
        const pairs = ((await res.json()) as DexPair[] | null) ?? [];
        for (const mint of batch) {
          const mine = pairs.filter((p) => p.baseToken.address === mint || p.quoteToken.address === mint);
          if (mine.length) markets.set(mint, summarize(mint, mine));
        }
      } catch (e) {
        for (const mint of batch) failed.set(mint, (e as Error).message);
      }
    }),
  );

  return { markets, failed };
}
