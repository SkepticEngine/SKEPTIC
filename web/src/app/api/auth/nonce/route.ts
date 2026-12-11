import { featureGate } from "@/lib/features";
import { cookies } from "next/headers";
import { isSameOrigin, jsonError, readJson, requestOrigin } from "@/lib/auth/request";
import { NONCE_COOKIE, NONCE_PURPOSE, cookieOptions } from "@/lib/auth/session";
import { NONCE_TTL_SECONDS, buildMessage, newNonce, normalizeAddress } from "@/lib/auth/siws";
import { nowSeconds, signToken } from "@/lib/auth/token";
import { rateLimit } from "@/lib/guard";

/**
 * POST /api/auth/nonce  { address }
 * Issues a fresh single-use nonce and returns the exact message to sign.
 * The challenge travels in a signed httpOnly cookie, so no server storage is needed.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "bad_origin", "Cross-site request rejected.");
  const off = await featureGate("sign_in");
  if (off) return off;
  const limited = await rateLimit(request, "auth-nonce");
  if (limited) return limited;

  const body = await readJson(request);
  const address = normalizeAddress(body?.address);
  if (!address) return jsonError(400, "bad_address", "A valid Solana wallet address is required.");

  const origin = requestOrigin(request);
  const iat = nowSeconds();
  const exp = iat + NONCE_TTL_SECONDS;
  const fields = {
    domain: origin.host,
    uri: origin.origin,
    address,
    nonce: newNonce(),
    issuedAt: new Date(iat * 1000).toISOString(),
    expirationTime: new Date(exp * 1000).toISOString(),
  };

  const store = await cookies();
  store.set(NONCE_COOKIE, signToken(NONCE_PURPOSE, { ...fields, exp }), {
    ...cookieOptions(NONCE_TTL_SECONDS),
    path: "/api/auth",
    sameSite: "strict",
  });

  return Response.json(
    { message: buildMessage(fields), expiresAt: exp },
    { headers: { "cache-control": "no-store" } },
  );
}
