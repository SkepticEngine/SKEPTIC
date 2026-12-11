import { cookies } from "next/headers";
import { consumeNonce } from "@/lib/auth/nonce-store";
import { isSameOrigin, jsonError, readJson, requestOrigin } from "@/lib/auth/request";
import {
  NONCE_COOKIE,
  NONCE_PURPOSE,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  cookieOptions,
  createSessionToken,
  readSessionToken,
} from "@/lib/auth/session";
import { type SiwsFields, buildMessage, normalizeAddress, verifySignature } from "@/lib/auth/siws";
import { verifyToken } from "@/lib/auth/token";
import { audit } from "@/lib/guard";

/**
 * POST /api/auth/verify  { address, signature }   (signature: base64 of the 64-byte ed25519 signature)
 * Rebuilds the challenge from the signed nonce cookie, checks the wallet's
 * signature, burns the nonce and sets the session cookie.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "bad_origin", "Cross-site request rejected.");

  const store = await cookies();
  const challenge = verifyToken<SiwsFields & { exp: number }>(NONCE_PURPOSE, store.get(NONCE_COOKIE)?.value);
  // One attempt per nonce, whatever the outcome.
  store.delete({ name: NONCE_COOKIE, path: "/api/auth" });

  if (!challenge) {
    return jsonError(401, "nonce_invalid", "The sign-in request expired or was already used. Please try again.");
  }

  const body = await readJson(request);
  const address = normalizeAddress(body?.address);
  if (!address || address !== challenge.address) {
    return jsonError(401, "address_mismatch", "The connected wallet does not match the sign-in request.");
  }

  const origin = requestOrigin(request);
  if (challenge.domain !== origin.host || challenge.uri !== origin.origin) {
    return jsonError(401, "domain_mismatch", "The sign-in request was issued for a different site.");
  }

  let signature: Uint8Array;
  try {
    signature = typeof body?.signature === "string" ? Buffer.from(body.signature, "base64") : new Uint8Array();
  } catch {
    signature = new Uint8Array();
  }

  if (!consumeNonce(challenge.nonce, challenge.exp)) {
    return jsonError(401, "nonce_used", "This sign-in request was already used. Please try again.");
  }

  if (!verifySignature(address, buildMessage(challenge), signature)) {
    audit(request, { action: "auth.sign_in", wallet: address, outcome: "denied", meta: { reason: "bad_signature" } });
    return jsonError(401, "bad_signature", "The signature could not be verified for this wallet.");
  }

  const token = createSessionToken(address);
  store.set(SESSION_COOKIE, token, cookieOptions(SESSION_TTL_SECONDS));
  audit(request, { action: "auth.sign_in", wallet: address });

  return Response.json({ session: readSessionToken(token) }, { headers: { "cache-control": "no-store" } });
}
