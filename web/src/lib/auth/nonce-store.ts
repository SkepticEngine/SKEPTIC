import { nowSeconds } from "./token";

/**
 * Records nonces that were already used, until they expire, so a captured
 * nonce cookie + signature cannot be replayed. The nonce cookie is also
 * deleted on use, which covers the normal browser flow.
 *
 * Limitation: this lives in the memory of one server process. With several
 * instances (serverless, multiple pods) replay protection holds only per
 * instance until a shared store (Redis/Postgres) replaces this map.
 */

const used = new Map<string, number>(); // nonce -> exp (unix seconds)
const MAX_ENTRIES = 50_000;

function sweep(now: number) {
  for (const [nonce, exp] of used) if (exp <= now) used.delete(nonce);
}

/** Marks the nonce as used. Returns false if it had been used before. */
export function consumeNonce(nonce: string, exp: number): boolean {
  const now = nowSeconds();
  if (used.size > MAX_ENTRIES / 2) sweep(now);
  if (used.has(nonce)) return false;
  if (used.size >= MAX_ENTRIES) return false; // fail closed under flooding
  used.set(nonce, exp);
  return true;
}
