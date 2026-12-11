import { featureGate } from "@/lib/features";
import { PAID } from "@/lib/access/config";
import { accessError, caller, idempotencyKey, missingKey, signInRequired } from "@/lib/access/server";
import { isSameOrigin, jsonError, readJson } from "@/lib/auth/request";
import { charged } from "@/lib/credits";
import { devDna } from "@/lib/dev-dna";
import { audit, rateLimit } from "@/lib/guard";
import { describeError } from "@/lib/investigate/rpc";
import { investigate, InvestigateError, isSolanaAddress } from "@/lib/investigate";
import { assertCaseRoom, saveCombined, SavedError, type CombinedReport } from "@/lib/saved";
import { shadowHolders } from "@/lib/shadow-holders";
import { proofOfUtility } from "@/lib/utility";

export const maxDuration = 240;

/**
 * POST /api/combined   { mint }   (signed in, Idempotency-Key header)
 * Combined Intelligence Report (paid in SC): Advanced Investigation, Detailed DEV DNA,
 * Expanded Holder Analysis and a Utility Evidence Review for one token, run together
 * and saved as one Case File. Returns { caseFileId }.
 *
 * Charged once the investigation is delivered; a part that cannot be read is shown as
 * unavailable with the reason (as everywhere else). If the investigation itself fails
 * nothing is charged.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "cross_site", "Cross-site requests are not allowed.");
  const off = await featureGate("combined", "paid", "investigate");
  if (off) return off;
  const who = await caller(request);
  if (!who.wallet) return signInRequired("run a Combined Intelligence Report");
  const wallet = who.wallet;
  const limited = await rateLimit(request, "combined", wallet);
  if (limited) return limited;
  const key = idempotencyKey(request);
  if (!key) return missingKey();
  const body = await readJson(request);
  const mint = typeof body?.mint === "string" ? body.mint.trim() : "";
  if (!isSolanaAddress(mint)) return jsonError(400, "invalid_address", "That is not a valid Solana address.");
  const tier = who.membership.tier;

  try {
    await assertCaseRoom(wallet, tier); // it is saved as a Case File: check before charging
    const { result, operation } = await charged({ wallet, service: "combined_report", tier, idempotencyKey: key, target: mint }, async () => {
      const [inv, dna, shadow, utility] = await Promise.allSettled([
        investigate(mint, { advanced: { holderPages: PAID.holderPages, deployerPages: 20 } }),
        devDna(mint, { newestPages: PAID.devDnaPages }),
        shadowHolders(mint, { wallets: PAID.shadowWallets }),
        proofOfUtility({ mint }, { store: true, liveTest: false }),
      ]);
      if (inv.status === "rejected") throw inv.reason; // no investigation, no charge
      const report: CombinedReport = {
        version: 1,
        kind: "combined",
        mint,
        generatedAt: new Date().toISOString(),
        investigation: inv.value,
        devDna: dna.status === "fulfilled" ? { status: "ok", data: dna.value } : { status: "unavailable", reason: describeError(dna.reason) },
        shadowHolders:
          shadow.status === "fulfilled" ? { status: "ok", data: shadow.value } : { status: "unavailable", reason: describeError(shadow.reason) },
        utility:
          utility.status === "fulfilled"
            ? { status: "ok", reportId: utility.value.id, classification: utility.value.classification.label }
            : { status: "unavailable", reason: describeError(utility.reason) },
      };
      const saved = await saveCombined(wallet, report, tier);
      return { result: saved, ref: saved.id };
    });
    audit(request, { action: "combined.run", wallet, target: mint, meta: { caseFileId: result.id, price: operation.price } });
    audit(request, { action: "credits.charge", wallet, target: mint, meta: { service: "combined_report", price: operation.price } });
    return Response.json({ caseFileId: result.id, charge: { service: "combined_report", price: operation.price } }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (e) {
    const access = accessError(e);
    if (access) return access;
    if (e instanceof SavedError) return jsonError(e.status, e.code, e.message);
    if (e instanceof InvestigateError) return jsonError(e.status, e.code, e.message);
    console.error("combined report failed", e);
    return jsonError(500, "internal", "The Combined Intelligence Report could not be completed. No credits were charged.");
  }
}
