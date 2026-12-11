/**
 * Server-side session revocation. Session cookies are signed tokens (no session table),
 * so a copied cookie used to stay valid until it expired. Signing out now records
 * "sessions valid after <now>" for the wallet, and every token issued before that is
 * refused: sign-out ends the session on every device.
 *
 * The cut-off is cached for 30 s per wallet, so another server can accept a revoked
 * token for at most that long. If the database cannot be read, sessions stay valid
 * (signing in must not depend on the database being up).
 */
import { eq } from "drizzle-orm";
import { db, hasDatabase, schema } from "../db";

const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; validAfterMs: number | null }>();

async function validAfter(wallet: string): Promise<number | null> {
  const hit = cache.get(wallet);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.validAfterMs;
  const [row] = await db()
    .select({ v: schema.users.sessionsValidAfter })
    .from(schema.users)
    .where(eq(schema.users.wallet, wallet))
    .limit(1);
  const validAfterMs = row?.v ? row.v.getTime() : null;
  if (cache.size > 10_000) cache.clear();
  cache.set(wallet, { at: Date.now(), validAfterMs });
  return validAfterMs;
}

/** True when the token (issued at `iat`, unix seconds) was revoked by a later sign-out. */
export async function isRevoked(wallet: string, iat: number): Promise<boolean> {
  if (!hasDatabase()) return false;
  try {
    const cutoff = await validAfter(wallet);
    return cutoff !== null && iat * 1000 < cutoff;
  } catch (e) {
    console.error("session revocation check failed; treating the session as valid", e);
    return false;
  }
}

/** Revokes every session of the wallet issued before now. */
export async function revokeSessions(wallet: string): Promise<void> {
  if (!hasDatabase()) return;
  // whole seconds: a token signed in the same second as this sign-out stays valid
  const now = new Date(Math.floor(Date.now() / 1000) * 1000);
  await db()
    .insert(schema.users)
    .values({ wallet, sessionsValidAfter: now })
    .onConflictDoUpdate({ target: schema.users.wallet, set: { sessionsValidAfter: now } });
  cache.set(wallet, { at: Date.now(), validAfterMs: now.getTime() });
}
