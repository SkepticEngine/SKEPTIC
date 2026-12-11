import { caller } from "@/lib/access/server";
import { getBalance } from "@/lib/credits";
import { rateLimit } from "@/lib/guard";
import { getMembership } from "@/lib/membership";
import { disabledFeatures } from "@/lib/features";
import { paymentConfig } from "@/lib/payments/usdc";
import { peek } from "@/lib/usage";

/**
 * GET /api/membership[?refresh=1]
 * The caller's tier (from on-chain SKPT), what is left of today's scans and this
 * month's utility checks, and the credit balance. `refresh=1` re-reads the SKPT balance.
 */
export async function GET(request: Request) {
  const who = await caller(request);
  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  if (refresh && who.wallet) {
    const limited = await rateLimit(request, "membership-refresh", who.wallet);
    if (limited) return limited;
  }
  const membership = refresh && who.wallet ? await getMembership(who.wallet, { refresh: true }) : who.membership;
  const tier = membership.tier;
  const [scans, utilityChecks, credits, disabled] = await Promise.all([
    peek(who.key, "scan", tier),
    peek(who.key, "utility_check", tier),
    who.wallet ? getBalance(who.wallet) : Promise.resolve(null),
    disabledFeatures(),
  ]);
  const pay = paymentConfig();
  return Response.json(
    {
      signedIn: !!who.wallet,
      wallet: who.wallet,
      ...membership,
      usage: { scans, utilityChecks },
      credits,
      payments: { enabled: pay.enabled && !("payments" in disabled), cluster: pay.cluster, reason: "payments" in disabled ? "Buying credits is temporarily unavailable." : pay.reason },
      disabled,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
