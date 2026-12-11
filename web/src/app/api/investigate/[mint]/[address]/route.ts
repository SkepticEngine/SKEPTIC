import { caller, accessError, allowanceUsed } from "@/lib/access/server";
import { evmRef, isEvmAddress, isEvmChain } from "@/lib/chains";
import { featureGate } from "@/lib/features";
import { rateLimit } from "@/lib/guard";
import { InvestigateError } from "@/lib/investigate";
import { investigateEvmCached } from "@/lib/investigate/evm/cache";
import { recordPublicScan } from "@/lib/investigate/public-scans";
import { consume, release } from "@/lib/usage";

export const maxDuration = 60;

/**
 * GET /api/investigate/<chain>/<address>: the Investigate report of an EVM token
 * (chain: base, bsc, ethereum). Only while the `evm` feature is switched on.
 *
 * The first segment is a chain name here and a Solana mint in /api/investigate/<mint>, so
 * the two never clash: a chain name is never a valid mint and a mint is never followed by
 * a second segment. Counts one basic scan of the caller's daily allowance, keyed by
 * "<chain>:<address>". `?summary=0` skips the AI summary. No paid (advanced) version yet.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/investigate/[mint]/[address]">) {
  const off = await featureGate("investigate", "evm");
  if (off) return off;
  const who = await caller(request);
  const limited = await rateLimit(request, "investigate", who.wallet);
  if (limited) return limited;
  const { mint: chain, address: raw } = await ctx.params;
  const address = decodeURIComponent(raw).trim().toLowerCase();
  const summary = new URL(request.url).searchParams.get("summary") !== "0";
  const tier = who.membership.tier;

  try {
    if (!isEvmChain(chain)) throw new InvestigateError("invalid_address", "Unknown chain. Use base, bsc or ethereum.", 400);
    if (!isEvmAddress(address)) throw new InvestigateError("invalid_address", "That is not a valid EVM address (0x followed by 40 hex characters).", 400);
    const ref = evmRef(chain, address);
    const use = await consume(who.key, "scan", ref, tier);
    if (!use.allowed) {
      return allowanceUsed({ what: "basic scans for today", used: use.used, limit: use.limit, resetsAt: use.resetsAt, tier: tier.id, paidAlternative: null });
    }
    try {
      const { report, fresh } = await investigateEvmCached(chain, address, { summary });
      if (tier.id === "FREE" && fresh) await recordPublicScan(report);
      return Response.json(report, { headers: { "cache-control": "no-store", "x-scan-allowance": `${use.used}/${use.limit}` } });
    } catch (e) {
      if (!use.repeat) await release(who.key, "scan", ref, use.period);
      throw e;
    }
  } catch (e) {
    const access = accessError(e);
    if (access) return access;
    if (e instanceof InvestigateError) return Response.json({ error: e.code, message: e.message }, { status: e.status });
    console.error("evm investigate failed", e instanceof Error ? e.message : "unknown error");
    return Response.json({ error: "internal", message: "The investigation could not be completed." }, { status: 500 });
  }
}
