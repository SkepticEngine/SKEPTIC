import { featureGate } from "@/lib/features";
import { PAID } from "@/lib/access/config";
import { accessError, caller, idempotencyKey, missingKey, signInRequired } from "@/lib/access/server";
import { charged } from "@/lib/credits";
import { audit, rateLimit } from "@/lib/guard";
import { InvestigateError } from "@/lib/investigate";
import { shadowHolders } from "@/lib/shadow-holders";

export const maxDuration = 120;

/**
 * GET /api/shadow-holders/<mint>?wallets=15
 * Shadow Holders report: POTENTIAL shared-funding groups and transfer links among the
 * top personal wallets. The number of wallets is capped by the membership tier
 * (expanded Shadow Holders for holders). Cached in memory for 10 minutes; `cost`
 * reports the RPC requests (Helius credits) the lookup used.
 *
 * `?expanded=1` is the Expanded Holder Analysis (paid in SC, signed-in, Idempotency-Key).
 */
export async function GET(request: Request, ctx: RouteContext<"/api/shadow-holders/[mint]">) {
  const off = await featureGate("shadow_holders", ...(new URL(request.url).searchParams.get("expanded") === "1" ? (["paid"] as const) : []));
  if (off) return off;
  const who = await caller(request);
  const limited = await rateLimit(request, "shadow-holders", who.wallet);
  if (limited) return limited;
  const { mint } = await ctx.params;
  const params = new URL(request.url).searchParams;
  const tier = who.membership.tier;

  try {
    if (params.get("expanded") === "1") {
      if (!who.wallet) return signInRequired("run an Expanded Holder Analysis");
      const key = idempotencyKey(request);
      if (!key) return missingKey();
      const { result, operation } = await charged(
        { wallet: who.wallet, service: "expanded_holders", tier, idempotencyKey: key, target: mint },
        async () => ({ result: await shadowHolders(mint, { wallets: PAID.shadowWallets }), ref: mint }),
      );
      audit(request, { action: "credits.charge", wallet: who.wallet, target: mint, meta: { service: "expanded_holders", price: operation.price } });
      return Response.json({ ...result, charge: { service: "expanded_holders", price: operation.price } }, { headers: { "cache-control": "no-store" } });
    }
    const asked = Number(params.get("wallets") ?? tier.expanded.shadowWallets);
    const wallets = Math.min(tier.expanded.shadowWallets, Number.isFinite(asked) && asked > 0 ? asked : tier.expanded.shadowWallets);
    const report = await shadowHolders(mint, { wallets });
    return Response.json(report, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const access = accessError(e);
    if (access) return access;
    if (e instanceof InvestigateError) {
      return Response.json({ error: e.code, message: e.message }, { status: e.status });
    }
    console.error("shadow-holders failed", e);
    return Response.json({ error: "internal", message: "The holder analysis could not be completed." }, { status: 500 });
  }
}
