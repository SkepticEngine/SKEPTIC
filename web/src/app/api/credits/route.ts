import { signInRequired } from "@/lib/access/server";
import { getSession } from "@/lib/auth/session";
import { getBalance, history } from "@/lib/credits";
import { listPayments } from "@/lib/payments/usdc";

/** GET /api/credits — balance, billing history and USDC orders of the signed-in wallet. */
export async function GET() {
  const wallet = (await getSession())?.address;
  if (!wallet) return signInRequired("see your credits");
  try {
    const [balance, transactions, payments] = await Promise.all([getBalance(wallet), history(wallet), listPayments(wallet)]);
    return Response.json({ ...balance, transactions, payments }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("credits read failed", e);
    return Response.json({ error: "server_error", message: "Your credits could not be read right now." }, { status: 500 });
  }
}
