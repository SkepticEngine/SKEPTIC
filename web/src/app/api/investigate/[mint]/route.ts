import { featureGate } from "@/lib/features";
import { investigateCached } from "@/lib/investigate/cache";
import { recordPublicScan } from "@/lib/investigate/public-scans";
import { PAID, priceFor } from "@/lib/access/config";
import { accessError, allowanceUsed, caller, idempotencyKey, missingKey, signInRequired } from "@/lib/access/server";
import { charged } from "@/lib/credits";
import { audit, rateLimit } from "@/lib/guard";
import { investigate, InvestigateError, isSolanaAddress } from "@/lib/investigate";
import { consume, release } from "@/lib/usage";

export const maxDuration = 90;

/**
 * GET /api/investigate/<mint>
 * Returns the Investigate v1 report as JSON. Always fresh: on-chain state changes.
 * `?summary=0` skips the AI summary (faster; the summary section is then unavailable).
 *
 * Basic: counts one scan of the caller's daily allowance (the same token again the
 * same UTC day is free). When the allowance is used up the answer is 429
 * `allowance_used`.
 *
 * `?advanced=1` runs an Advanced Investigation (paid in SC, signed-in only, needs an
 * Idempotency-Key header): full holder count and a deeper deployer search. It does not
 * use the allowance.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/investigate/[mint]">) {
  const off = await featureGate("investigate", ...(new URL(request.url).searchParams.get("advanced") === "1" ? (["paid"] as const) : []));
  if (off) return off;
  const who = await caller(request);
  const limited = await rateLimit(request, "investigate", who.wallet);
  if (limited) return limited;
  const { mint: raw } = await ctx.params;
  const mint = decodeURIComponent(raw).trim();
  const params = new URL(request.url).searchParams;
  const summary = params.get("summary") !== "0";
  const tier = who.membership.tier;

  try {
    if (params.get("advanced") === "1") {
      if (!who.wallet) return signInRequired("run an Advanced Investigation");
      const key = idempotencyKey(request);
      if (!key) return missingKey();
      const { result, operation } = await charged(
        { wallet: who.wallet, service: "advanced_investigation", tier, idempotencyKey: key, target: mint },
        async () => {
          const report = await investigate(mint, { summary, advanced: { holderPages: PAID.holderPages, deployerPages: 20 } });
          return { result: report, ref: mint };
        },
      );
      audit(request, { action: "credits.charge", wallet: who.wallet, target: mint, meta: { service: "advanced_investigation", price: operation.price } });
      return Response.json({ ...result, charge: { service: "advanced_investigation", price: operation.price } }, { headers: { "cache-control": "no-store" } });
    }

    // Basic scan: only a real address can use the allowance
    if (!isSolanaAddress(mint)) throw new InvestigateError("invalid_address", "That is not a valid Solana address.", 400);
    const use = await consume(who.key, "scan", mint, tier);
    if (!use.allowed) {
      return allowanceUsed({
        what: "basic scans for today",
        used: use.used,
        limit: use.limit,
        resetsAt: use.resetsAt,
        tier: tier.id,
        paidAlternative: who.wallet
          ? { service: "advanced_investigation", name: "Advanced Investigation", price: priceFor("advanced_investigation", tier).price }
          : null,
      });
    }
    try {
      // a report built in the last 90 seconds is reused (see lib/investigate/cache.ts)
      const { report, fresh } = await investigateCached(mint, { summary });
      // free-tier scans feed the anonymous public history; holders' scans stay private
      if (tier.id === "FREE" && fresh) await recordPublicScan(report);
      return Response.json(report, {
        headers: { "cache-control": "no-store", "x-scan-allowance": `${use.used}/${use.limit}` },
      });
    } catch (e) {
      // a failed scan does not use up the allowance
      if (!use.repeat) await release(who.key, "scan", mint, use.period);
      throw e;
    }
  } catch (e) {
    const access = accessError(e);
    if (access) return access;
    if (e instanceof InvestigateError) {
      return Response.json({ error: e.code, message: e.message }, { status: e.status });
    }
    console.error("investigate failed", e);
    return Response.json({ error: "internal", message: "The investigation could not be completed." }, { status: 500 });
  }
}
