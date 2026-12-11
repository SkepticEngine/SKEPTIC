/** Shared pieces for the /api/watchlist and /api/case-files route handlers. */
import { isSameOrigin, jsonError } from "../auth/request";
import { getSession } from "../auth/session";
import { rateLimit } from "../guard";
import { SavedError } from ".";

/**
 * The signed-in wallet, or an error response. Mutating requests must also be
 * same-origin, and count against the wallet's `saved` rate limit.
 */
export async function requireWallet(request: Request, mutating = false): Promise<string | Response> {
  if (mutating && !isSameOrigin(request)) return jsonError(403, "cross_site", "Cross-site requests are not allowed.");
  const session = await getSession();
  if (!session) return jsonError(401, "not_signed_in", "Sign in with your wallet to use your watchlist and case files.");
  if (mutating) {
    const limited = await rateLimit(request, "saved", session.address);
    if (limited) return limited;
  }
  return session.address;
}

export function savedError(e: unknown): Response {
  if (e instanceof SavedError) return jsonError(e.status, e.code, e.message);
  console.error("saved research failed", e);
  return jsonError(500, "server_error", "Your saved research could not be reached right now. Try again in a moment.");
}

export const noStore = { "cache-control": "no-store" };
