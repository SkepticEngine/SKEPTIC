/** What DexScreener's pool list can and cannot tell. Safe to import on the client. */
import type { LiquidityData, TradesData } from "./types";

/** DexScreener's token-pairs endpoint lists at most this many pools for one token. */
export const DEX_POOL_CAP = 30;

/** True when the list is full: there may be more pools, so sums over it are minimums. */
export const liquidityIsPartial = (l: Pick<LiquidityData, "pairCount">) => l.pairCount >= DEX_POOL_CAP;

/** The same for trade counters. Reports saved before `poolsListFull` fall back to the pools counted. */
export const tradesArePartial = (t: Pick<TradesData, "pairsCounted" | "poolsListFull">) => t.poolsListFull ?? t.pairsCounted >= DEX_POOL_CAP;

/** A curve reserve for display: "21.25", "0.004870" → "0.00487" (never rounded down to 0). */
export const formatReserve = (n: number) =>
  n.toLocaleString("en-US", n >= 1 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 4 });

export type LiquidityHeadline =
  | { kind: "pools"; usd: number; partial: boolean }
  | { kind: "curve"; amount: number; symbol: string }
  | { kind: "not-reported" };

/**
 * The one liquidity figure to show for a token. With no pool that reports liquidity the
 * total is 0, which is not "$0 of liquidity": show what an active pump.fun curve holds,
 * or say it is not reported.
 */
export function liquidityHeadline(l: LiquidityData): LiquidityHeadline {
  if (l.pricedPairCount) return { kind: "pools", usd: l.totalLiquidityUsd, partial: liquidityIsPartial(l) };
  const curve = l.bondingCurve && !l.bondingCurve.complete ? l.bondingCurve : null;
  // Reports saved before quote-aware curves carry only `realSol` (always SOL then).
  const amount = curve ? (curve.quoteAmount ?? curve.realSol) : null;
  return curve && amount !== null ? { kind: "curve", amount, symbol: curve.quoteSymbol ?? "SOL" } : { kind: "not-reported" };
}

/** How far above Solana's supply × price a market cap must be before it is called out. */
const MARKET_CAP_MARGIN = 1.5;

/**
 * Supply on Solana × price, when DexScreener's market cap is far above it. A market cap
 * larger than everything minted on Solana counts supply elsewhere (e.g. a stablecoin on
 * several chains). Null when the two agree or cannot be compared.
 */
export function solanaValueBelowMarketCap(l: Pick<LiquidityData, "marketCapUsd" | "priceUsd">, solanaSupply: number): number | null {
  if (l.marketCapUsd === null || l.priceUsd === null) return null;
  const value = solanaSupply * l.priceUsd;
  return value > 0 && l.marketCapUsd > value * MARKET_CAP_MARGIN ? value : null;
}

export const POOL_CAP_NOTE = `DexScreener lists at most ${DEX_POOL_CAP} pools for a token and this list is full, so pools beyond it are not counted: liquidity, volume and trade counts are minimums.`;
