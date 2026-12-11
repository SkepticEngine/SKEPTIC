import { featureGate } from "@/lib/features";
import { priceFor } from "@/lib/access/config";
import { isSameOrigin, jsonError, readJson } from "@/lib/auth/request";
import { accessError, allowanceUsed, caller, idempotencyKey, missingKey, signInRequired } from "@/lib/access/server";
import { charged } from "@/lib/credits";
import { audit, rateLimit } from "@/lib/guard";
import { proofOfUtility } from "@/lib/utility";
import { InputError, parseInput, parseLiveTestOption } from "@/lib/utility/input";
import type { LiveTestReason } from "@/lib/utility/livetest/types";
import { evidenceStore, targetKey } from "@/lib/utility/storage";
import type { UtilityReport } from "@/lib/utility/types";
import { consume, release } from "@/lib/usage";

export const maxDuration = 240;

/** Live Test outcomes where SKEPTIC could not run the test itself: nothing is charged. */
const NOT_RUN: LiveTestReason[] = ["invalid_url", "blocked_target", "busy", "browser_unavailable", "internal_error", "request_limit", "timeout"];

class NotRun extends Error {
  constructor(readonly report: UtilityReport) {
    super(`Live Test did not run: ${report.liveTest?.reason ?? "unknown"}`);
  }
}

/**
 * POST /api/utility   body: { mint?, url?, github?, programId?, liveTest?, useCredits? }
 * Runs Proof of Utility v1 (checks A, C, D), stores the report, returns it.
 *
 * Without `liveTest`: a lightweight check from the caller's monthly allowance (the same
 * target again in the same month is free). Once it is used up the answer is 429
 * `allowance_used`; send `useCredits: true` (signed in, Idempotency-Key header) to run
 * it as a paid Utility Evidence Review.
 *
 * `liveTest: true | "<url>"` adds the Live Test (check B) and is the paid Supported
 * Live Product Test (signed in, Idempotency-Key). If SKEPTIC could not run the test
 * (sandbox busy, blocked address…) the credits are released.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "cross_site", "Cross-site requests are not allowed.");
  const body = await readJson(request);
  if (!body) return Response.json({ error: "invalid_body", message: "Send a JSON object (at most 256 KB)." }, { status: 400 });
  try {
    const liveTest = parseLiveTestOption(body);
    const off = await featureGate("verify", ...(liveTest ? (["live_test", "paid"] as const) : body.useCredits === true ? (["paid"] as const) : []));
    if (off) return off;
    const input = parseInput({ ...(typeof liveTest === "string" && !body.mint && !body.url ? { url: liveTest } : {}), ...body });
    const who = await caller(request);
    const { wallet } = who;
    const tier = who.membership.tier;
    const limited =
      (await rateLimit(request, "verify", wallet)) ?? (liveTest ? await rateLimit(request, "live-test", wallet) : null);
    if (limited) return limited;
    const target = targetKey({ input });
    const done = (report: UtilityReport, charge?: { service: string; price: number }) => {
      audit(request, {
        action: "utility.run",
        wallet,
        target,
        meta: { reportId: report.id, classification: report.classification.label, liveTest: !!liveTest, charge: charge ?? null },
      });
      return Response.json(charge ? { ...report, charge } : report, { headers: { "cache-control": "no-store" } });
    };

    try {
      // Paid: Live Test, or a review beyond the allowance
      if (liveTest || body.useCredits === true) {
        const service = liveTest ? "live_test" : "utility_review";
        if (!wallet) return signInRequired(liveTest ? "run a Live Test" : "pay for a Utility Evidence Review");
        const key = idempotencyKey(request);
        if (!key) return missingKey();
        try {
          const { result, operation } = await charged({ wallet, service, tier, idempotencyKey: key, target }, async () => {
            const report = await proofOfUtility(input, { store: true, liveTest });
            if (liveTest && report.liveTest && NOT_RUN.includes(report.liveTest.reason)) throw new NotRun(report);
            return { result: report, ref: report.id };
          });
          audit(request, { action: "credits.charge", wallet, target, meta: { service, price: operation.price, reportId: result.id } });
          return done(result, { service, price: operation.price });
        } catch (e) {
          // the check ran but the Live Test could not: credits were released, show the report
          if (e instanceof NotRun) return done(e.report, { service, price: 0 });
          throw e;
        }
      }

      // Free: monthly allowance
      const use = await consume(who.key, "utility_check", target, tier);
      if (!use.allowed) {
        return allowanceUsed({
          what: "utility checks for this month",
          used: use.used,
          limit: use.limit,
          resetsAt: use.resetsAt,
          tier: tier.id,
          paidAlternative: wallet ? { service: "utility_review", name: "Utility Evidence Review", price: priceFor("utility_review", tier).price } : null,
        });
      }
      try {
        return done(await proofOfUtility(input, { store: true, liveTest: false }));
      } catch (e) {
        if (!use.repeat) await release(who.key, "utility_check", target, use.period);
        throw e;
      }
    } catch (e) {
      audit(request, { action: "utility.run", wallet, target, outcome: "failed", meta: { liveTest: !!liveTest } });
      throw e;
    }
  } catch (e) {
    const access = accessError(e);
    if (access) return access;
    if (e instanceof InputError) return Response.json({ error: "invalid_input", message: e.message }, { status: 400 });
    console.error("proof of utility failed", e);
    return Response.json({ error: "internal", message: "The verification could not be completed." }, { status: 500 });
  }
}

/**
 * GET /api/utility?mint=…  (or url= / github= / programId=)
 * Lists stored reports for that target, most recent first.
 */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  try {
    const input = parseInput(params);
    const reports = await evidenceStore().listByTarget(targetKey({ input }));
    return Response.json({ target: targetKey({ input }), reports }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof InputError) return Response.json({ error: "invalid_input", message: e.message }, { status: 400 });
    throw e;
  }
}
