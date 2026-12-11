import { cookies } from "next/headers";
import { isSameOrigin, jsonError } from "@/lib/auth/request";
import { getSession, SESSION_COOKIE } from "@/lib/auth/session";
import { audit } from "@/lib/guard";
import { revokeSessions } from "@/lib/auth/revocation";

/**
 * POST /api/auth/signout
 * Clears the session cookie and revokes every session of the wallet issued before now
 * (see lib/auth/revocation.ts), so a copied cookie stops working too.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "bad_origin", "Cross-site request rejected.");
  const wallet = (await getSession())?.address;
  if (wallet) {
    // ends this wallet's sessions everywhere, not only this cookie
    await revokeSessions(wallet).catch((e) => console.error("session revoke failed", e));
    audit(request, { action: "auth.sign_out", wallet });
  }
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  return Response.json({ session: null }, { headers: { "cache-control": "no-store" } });
}
