import { featureGate } from "@/lib/features";
import { PAID } from "@/lib/access/config";
import { accessError, caller, idempotencyKey, missingKey, signInRequired } from "@/lib/access/server";
import { charged } from "@/lib/credits";
import { devDna, DevDnaError } from "@/lib/dev-dna";
import { audit, rateLimit } from "@/lib/guard";

export const maxDuration = 90;

/**
 * GET /api/dev-dna/<wallet or mint>
 * DEV DNA report as JSON. How much recent history is read depends on the membership
 * tier (expanded DEV DNA for holders). Results are cached in memory for 10 minutes to
 * keep Helius credit use bounded; `usage.cached` says when a result came from the cache.
 *
 * `?detailed=1` is Detailed DEV DNA (paid in SC, signed-in, Idempotency-Key header).
 */
export async function GET(request: Request, ctx: RouteContext<"/api/dev-dna/[address]">) {
  const off = await featureGate("dev_dna", ...(new URL(request.url).searchParams.get("detailed") === "1" ? (["paid"] as const) : []));
  if (off) return off;
  const who = await caller(request);
  const limited = await rateLimit(request, "dev-dna", who.wallet);
  if (limited) return limited;
  const { address } = await ctx.params;
  const tier = who.membership.tier;

  try {
    if (new URL(request.url).searchParams.get("detailed") === "1") {
      if (!who.wallet) return signInRequired("run a Detailed DEV DNA");
      const key = idempotencyKey(request);
      if (!key) return missingKey();
      const { result, operation } = await charged(
        { wallet: who.wallet, service: "detailed_dev_dna", tier, idempotencyKey: key, target: address },
        async () => ({ result: await devDna(address, { newestPages: PAID.devDnaPages }), ref: address }),
      );
      audit(request, { action: "credits.charge", wallet: who.wallet, target: address, meta: { service: "detailed_dev_dna", price: operation.price } });
      return Response.json({ ...result, charge: { service: "detailed_dev_dna", price: operation.price } }, { headers: { "cache-control": "no-store" } });
    }
    const report = await devDna(address, { newestPages: tier.expanded.devDnaPages });
    return Response.json(report, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const access = accessError(e);
    if (access) return access;
    if (e instanceof DevDnaError) {
      return Response.json({ error: e.code, message: e.message }, { status: e.status });
    }
    console.error("dev-dna failed", e);
    return Response.json({ error: "internal", message: "The DEV DNA lookup could not be completed." }, { status: 500 });
  }
}
