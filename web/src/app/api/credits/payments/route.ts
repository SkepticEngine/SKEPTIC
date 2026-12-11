import { featureGate } from "@/lib/features";
import { accessError, signInRequired } from "@/lib/access/server";
import { isSameOrigin, jsonError, readJson } from "@/lib/auth/request";
import { getSession } from "@/lib/auth/session";
import { audit, rateLimit } from "@/lib/guard";
import { createPayment } from "@/lib/payments/usdc";

/**
 * POST /api/credits/payments   { packageId }
 * Records a USDC order and returns { payment, transaction }: the base64 transaction for
 * the wallet to sign (it is not sent from the browser; see /api/credits/payments/<id>).
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "cross_site", "Cross-site requests are not allowed.");
  const off = await featureGate("payments");
  if (off) return off;
  const wallet = (await getSession())?.address;
  if (!wallet) return signInRequired("buy credits");
  const limited = await rateLimit(request, "payments", wallet);
  if (limited) return limited;
  const body = await readJson(request);
  try {
    const out = await createPayment(wallet, typeof body?.packageId === "string" ? body.packageId : "");
    audit(request, { action: "payment.create", wallet, target: out.payment.id, meta: { packageId: out.payment.packageId, usdc: out.payment.usdc, cluster: out.payment.cluster } });
    return Response.json(out, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (e) {
    const access = accessError(e);
    if (access) return access;
    console.error("payment create failed", e);
    return jsonError(500, "server_error", "The order could not be created. Try again in a moment.");
  }
}
