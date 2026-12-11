import { featureGate } from "@/lib/features";
import { caller } from "@/lib/access/server";
import { rateLimit } from "@/lib/guard";
import { findTokensOnSite } from "@/lib/investigate/from-website";
import { describeError } from "@/lib/investigate/rpc";

export const maxDuration = 60;

/**
 * GET /api/investigate/from-site?url=<website>
 * Finds the Solana token(s) a project website points to, so Investigate can run on one.
 * Only looks for contract addresses: it is not Proof of Utility and uses no allowance
 * (the Investigate run that follows does). 200 with `tokens`, or 422 with a reason.
 */
export async function GET(request: Request) {
  const off = await featureGate("investigate");
  if (off) return off;
  const who = await caller(request);
  const limited = await rateLimit(request, "site-lookup", who.wallet);
  if (limited) return limited;
  const url = new URL(request.url).searchParams.get("url")?.trim().slice(0, 500) ?? "";
  let failure: unknown = null;
  // one retry: the usual failure is a Solana data provider refusing a request under load
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await findTokensOnSite(url);
      if (!r.ok) return Response.json({ error: r.reason, message: r.message, host: r.host ?? null, others: r.others ?? [] }, { status: 422 });
      return Response.json(r, { headers: { "cache-control": "no-store" } });
    } catch (e) {
      failure = e;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
  // describeError never includes the RPC address or key
  console.error("site lookup failed:", describeError(failure));
  return Response.json(
    { error: "internal", message: "The website could not be checked right now. Try again in a moment, or paste the contract address." },
    { status: 503 },
  );
}
