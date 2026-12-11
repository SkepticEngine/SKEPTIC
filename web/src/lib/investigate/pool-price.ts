/**
 * Which of a token's pools carry a believable price.
 *
 * DexScreener prices each pool on its own. An abandoned or badly set up pool can quote a
 * token thousands of times above the market, and its liquidity in USD is computed from that
 * price: BONK once showed two such pools worth "$22M" next to a real market of $0.6M.
 * Picking the pool with the most liquidity then picks exactly the wrong one, and anyone
 * could open such a pool to make a token look large.
 *
 * So the market price comes from where money actually trades, and pools far away from it
 * are left out of price, market cap, liquidity and volume.
 */

export type PricedPool = {
  dexId: string;
  baseToken: { address: string };
  quoteToken: { address: string };
  priceUsd?: string;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
};

/** Quote tokens whose own USD price cannot be made up by a token's creator. */
const ANCHORS = new Set([
  "So11111111111111111111111111111111111111112", // SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  // EVM (lowercase): wrapped native coins and major stablecoins on Ethereum, Base and BNB Chain
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", // WETH (Ethereum)
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", // USDC (Ethereum)
  "0xdac17f958d2ee523a2206206994597c13d831ec7", // USDT (Ethereum)
  "0x4200000000000000000000000000000000000006", // WETH (Base)
  "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", // USDC (Base)
  "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c", // WBNB
  "0x55d398326f99059ff775485246999027b3197955", // USDT (BNB Chain)
  "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", // USDC (BNB Chain)
  "0xe9e7cea3dedca5984780bafc599bd69add087d56", // BUSD
  "0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270", // WPOL (Polygon)
  "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", // USDC (Polygon)
  "0x2791bca1f2de4661ed88a30c99a7a9449aa84174", // USDC.e (Polygon)
  "0xc2132d05d31c914a87c6611c10748aeb04b58e8f", // USDT (Polygon)
  "0xa1077a294dde1b09bb078844df40758a5d0f9a27", // WPLS (PulseChain)
  "0xefd766ccb38eaf1dfd701853bfce31359239f305", // DAI from Ethereum (PulseChain bridge)
  "0x15d38573d2feeb82e7ad5187ab8c1d52810b1f07", // USDC from Ethereum (PulseChain bridge)
  "0x0cb6f5a34ad42ec934882a05265a7d5f59b51a2f", // USDT from Ethereum (PulseChain bridge)
  "0x0bd7d308f8e1639fab988df18a8011f41eacad73", // WETH (Robinhood Chain)
  "0x5fc5360d0400a0fd4f2af552add042d716f1d168", // USDG (Robinhood Chain)
  "0xba876237b0f021a6c6d852d6c26e107997cc5e81", // WHYPE (Elysium)
  "0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65", // USDC (Elysium)
  "0x0000000000000000000000000000000000000000", // the native coin in Uniswap v4 pools (ETH, HYPE…)
]);

/** A pool priced more than this many times above or below the market is not trusted. */
const MAX_FACTOR = 2;
/** Below this (USD) there is too little trading to call a median price the market price. */
const MIN_WEIGHT = 500;

const price = (p: PricedPool) => Number(p.priceUsd ?? 0);
const liquidity = (p: PricedPool) => p.liquidity?.usd ?? 0;
const volume = (p: PricedPool) => p.volume?.h24 ?? 0;
/** Traded volume and liquidity are each easy to inflate alone: count the smaller one. */
const weight = (p: PricedPool) => Math.min(volume(p), liquidity(p));
const total = (pools: PricedPool[]) => pools.reduce((s, p) => s + weight(p), 0);

/** Price at which half of the weight trades lower and half higher. */
function medianPrice(pools: PricedPool[]): number {
  const sorted = [...pools].sort((a, b) => price(a) - price(b));
  const half = total(sorted) / 2;
  let seen = 0;
  for (const p of sorted) {
    seen += weight(p);
    if (seen >= half) return price(p);
  }
  return price(sorted[sorted.length - 1]);
}

const busiest = (pools: PricedPool[]) => [...pools].sort((a, b) => volume(b) - volume(a) || liquidity(b) - liquidity(a))[0];

/** The token's market price in USD, or null when no pool prices it. */
export function marketPrice(mint: string, pools: PricedPool[]): number | null {
  const priced = pools.filter((p) => p.baseToken.address === mint && price(p) > 0);
  if (!priced.length) return null;
  const anchored = priced.filter((p) => ANCHORS.has(p.quoteToken.address));
  if (total(anchored) >= MIN_WEIGHT) return medianPrice(anchored);
  // Bonding curves report volume but no liquidity.
  const top = anchored.length ? busiest(anchored) : null;
  if (top && volume(top) >= MIN_WEIGHT) return price(top);
  if (total(priced) >= MIN_WEIGHT) return medianPrice(priced);
  return price(busiest(priced));
}

export type PoolSelection<P> = {
  /** Pools to count, in the order given. */
  pools: P[];
  /** The pool whose price, market cap and price change describe the token best. */
  main: P | null;
  /** Pools left out that would have added liquidity. */
  mispriced: number;
};

export function selectPools<P extends PricedPool>(mint: string, all: P[]): PoolSelection<P> {
  const market = marketPrice(mint, all);
  if (market === null) return { pools: all, main: null, mispriced: 0 };
  const near = (p: P) => price(p) <= market * MAX_FACTOR && price(p) >= market / MAX_FACTOR;
  // A pool where the token is the quote side has no price of its own here. A pool without
  // liquidity (a finished bonding curve) adds nothing, so its old price does no harm.
  const pools = all.filter((p) => p.baseToken.address !== mint || !liquidity(p) || near(p));
  const main = pools
    .filter((p) => p.baseToken.address === mint && price(p) > 0 && near(p))
    .sort((a, b) => weight(b) - weight(a) || volume(b) - volume(a) || liquidity(b) - liquidity(a))[0];
  return { pools, main: main ?? null, mispriced: all.length - pools.length };
}

export const mispricedNote = (n: number) =>
  n === 1
    ? "1 pool quotes a price far from the market and is not counted."
    : `${n} pools quote a price far from the market and are not counted.`;
