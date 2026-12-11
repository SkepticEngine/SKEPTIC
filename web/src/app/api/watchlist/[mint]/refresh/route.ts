import { featureGate } from "@/lib/features";
import { allowanceUsed } from "@/lib/access/server";
import { getMembership } from "@/lib/membership";
import { audit, rateLimit } from "@/lib/guard";
import { consume, release, usageKey } from "@/lib/usage";
import { refreshWatchItem } from "@/lib/saved";
import { noStore, requireWallet, savedError } from "@/lib/saved/http";

export const maxDuration = 60;

/** POST /api/watchlist/<mint>/refresh — runs Investigate again and stores what it found. */
export async function POST(request: Request, ctx: RouteContext<"/api/watchlist/[mint]/refresh">) {
  const off = await featureGate("watchlist", "investigate");
  if (off) return off;
  const wallet = await requireWallet(request, true);
  if (wallet instanceof Response) return wallet;
  const limited = await rateLimit(request, "watchlist-refresh", wallet);
  if (limited) return limited;
  const target = decodeURIComponent((await ctx.params).mint);
  // a refresh is a basic scan: it uses the daily allowance (the same token twice a day is free)
  const { tier } = await getMembership(wallet);
  const key = usageKey(wallet, null);
  const use = await consume(key, "scan", target, tier);
  if (!use.allowed)
    return allowanceUsed({ what: "basic scans for today", used: use.used, limit: use.limit, resetsAt: use.resetsAt, tier: tier.id, paidAlternative: null });
  try {
    const item = await refreshWatchItem(wallet, target);
    audit(request, { action: "watchlist.refresh", wallet, target, meta: { risk: item.snapshot?.riskLevel ?? null } });
    return Response.json(item, { headers: noStore });
  } catch (e) {
    if (!use.repeat) await release(key, "scan", target, use.period);
    audit(request, { action: "watchlist.refresh", wallet, target, outcome: "failed" });
    return savedError(e);
  }
}
