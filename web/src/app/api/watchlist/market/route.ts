import { fetchMarkets } from "@/lib/discover/market";
import { getMembership } from "@/lib/membership";
import { listWatchlist } from "@/lib/saved";
import { noStore, requireWallet, savedError } from "@/lib/saved/http";

export type WatchMarket = {
  /** Token logo from DexScreener (https only), or null. */
  icon: string | null;
  priceUsd: number | null;
  /** Price change over the last 24 hours, in percent, from the token's largest pool. */
  change24h: number | null;
  /** The token's main pool on DexScreener. */
  pairUrl: string | null;
};

/**
 * GET /api/watchlist/market — live price, 24h change and logo for the signed-in wallet's
 * watchlist, read from DexScreener on every visit (not from the saved snapshot, which only
 * changes on "Refresh research").
 */
export async function GET(request: Request) {
  const wallet = await requireWallet(request);
  if (wallet instanceof Response) return wallet;
  try {
    const { tier } = await getMembership(wallet);
    const { items } = await listWatchlist(wallet, tier);
    const mints = items.map((i) => i.mint);
    const markets: Record<string, WatchMarket> = {};
    if (mints.length) {
      const { markets: found } = await fetchMarkets(mints);
      for (const mint of mints) {
        const m = found.get(mint);
        if (!m) continue;
        markets[mint] = {
          icon: m.icon && /^https:\/\//.test(m.icon) ? m.icon : null,
          priceUsd: m.activity.priceUsd,
          change24h: m.activity.priceChangePct.h24,
          pairUrl: m.liquidity.pairs[0]?.url ?? null,
        };
      }
    }
    return Response.json({ markets }, { headers: noStore });
  } catch (e) {
    return savedError(e);
  }
}
