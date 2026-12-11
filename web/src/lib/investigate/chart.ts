/**
 * 7-day price history for a token's main pool, from GeckoTerminal's public OHLCV API
 * (4-hour candles, priced in USD for the token itself, not the quote currency).
 * Cached per pool for 5 minutes; GeckoTerminal allows about 30 calls a minute.
 */
export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

export type PriceHistory = {
  pool: string;
  source: "GeckoTerminal";
  interval: "4h";
  /** Oldest first. */
  candles: Candle[];
  /** Change from the first candle's open to the last close, in percent. */
  changePct: number | null;
  /** Sum of candle volumes (USD) over the period. */
  volumeUsd: number;
  url: string;
};

const TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; value: PriceHistory }>();

export class ChartError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** `network`: GeckoTerminal's network id ("solana" by default; "base", "bsc", "eth"). */
export async function priceHistory(mint: string, pool: string, network = "solana"): Promise<PriceHistory> {
  const key = `${network}:${mint}:${pool}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  const url = `https://api.geckoterminal.com/api/v2/networks/${network}/pools/${pool}/ohlcv/hour?aggregate=4&limit=42&currency=usd&token=${mint}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12_000), cache: "no-store" });
  } catch {
    throw new ChartError("GeckoTerminal could not be reached.", 502);
  }
  if (res.status === 404) throw new ChartError("GeckoTerminal has no price history for this pool.", 404);
  if (res.status === 429) throw new ChartError("GeckoTerminal is rate limiting requests; try again in a minute.", 503);
  if (!res.ok) throw new ChartError(`GeckoTerminal responded with HTTP ${res.status}.`, 502);

  const body = (await res.json()) as { data?: { attributes?: { ohlcv_list?: unknown[] } } };
  const list = body.data?.attributes?.ohlcv_list ?? [];
  const candles = list
    .filter((x): x is number[] => Array.isArray(x) && x.length >= 6 && x.every((n) => typeof n === "number" && Number.isFinite(n)))
    .map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v }))
    .sort((a, b) => a.t - b.t);
  if (candles.length < 2) throw new ChartError("Not enough price history for this pool yet.", 404);

  const first = candles[0].o;
  const last = candles[candles.length - 1].c;
  const value: PriceHistory = {
    pool,
    source: "GeckoTerminal",
    interval: "4h",
    candles,
    changePct: first > 0 ? ((last - first) / first) * 100 : null,
    volumeUsd: Math.round(candles.reduce((s, x) => s + x.v, 0)),
    url: `https://www.geckoterminal.com/${network}/pools/${pool}`,
  };
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return value;
}
