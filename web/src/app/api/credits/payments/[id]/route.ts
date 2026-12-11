import { accessError, signInRequired } from "@/lib/access/server";
import { isSameOrigin, jsonError, readJson } from "@/lib/auth/request";
import { getSession } from "@/lib/auth/session";
import { audit, rateLimit } from "@/lib/guard";
import { confirmPayment, PaymentError, submitPayment } from "@/lib/payments/usdc";

export const maxDuration = 90;

/**
 * POST /api/credits/payments/<id>   { transaction }  — the wallet-signed transaction
 *   (base64). The server sends it, waits for confirmation, verifies the transfer and
 *   adds the credits.
 * POST /api/credits/payments/<id>   {}  — recovery: look the order up on-chain by its
 *   reference and settle it if the transfer is there.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/credits/payments/[id]">) {
  if (!isSameOrigin(request)) return jsonError(403, "cross_site", "Cross-site requests are not allowed.");
  const wallet = (await getSession())?.address;
  if (!wallet) return signInRequired("buy credits");
  const limited = await rateLimit(request, "payments", wallet);
  if (limited) return limited;
  const { id } = await ctx.params;
  const body = await readJson(request);
  try {
    const payment =
      typeof body?.transaction === "string" ? await submitPayment(wallet, id, body.transaction) : await confirmPayment(wallet, id);
    audit(request, { action: "payment.confirm", wallet, target: id, meta: { credits: payment.credits, tx: payment.txSignature, cluster: payment.cluster } });
    return Response.json({ payment }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof PaymentError && e.code !== "not_confirmed")
      audit(request, { action: "payment.fail", wallet, target: id, outcome: "failed", meta: { code: e.code } });
    const access = accessError(e);
    if (access) return access;
    console.error("payment submit failed", e);
    return jsonError(500, "server_error", "The payment could not be checked right now. Your USDC is safe; use “Check payment” in a moment.");
  }
}
