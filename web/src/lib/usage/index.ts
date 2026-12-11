/**
 * Tier allowances: basic scans per UTC day and lightweight utility checks per UTC
 * month. Using the same subject again in the same period is free (re-opening a token
 * you already scanned today does not cost a scan).
 *
 * consume() before the work and release() if it fails, so a failed run never uses
 * up the allowance. Counted in Postgres (`usage_events`), or in memory without one.
 */
import { and, count, eq, sql } from "drizzle-orm";
import type { Tier } from "../access/config";
import { db, hasDatabase, schema } from "../db";

export type AllowanceKind = "scan" | "utility_check";

export type Allowance = { used: number; limit: number; remaining: number; resetsAt: string; period: string };

export type Consumed =
  | ({ allowed: true; repeat: boolean } & Allowance)
  | ({ allowed: false; repeat: false } & Allowance);

export function periodOf(kind: AllowanceKind, now = new Date()): { period: string; resetsAt: string } {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  if (kind === "scan") {
    return { period: now.toISOString().slice(0, 10), resetsAt: new Date(Date.UTC(y, m, now.getUTCDate() + 1)).toISOString() };
  }
  return { period: now.toISOString().slice(0, 7), resetsAt: new Date(Date.UTC(y, m + 1, 1)).toISOString() };
}

export const limitOf = (kind: AllowanceKind, tier: Tier) => (kind === "scan" ? tier.scansPerDay : tier.utilityChecksPerMonth);

/** Who is counted: the wallet when signed in, otherwise the IP. */
export const usageKey = (wallet: string | null, ip: string | null) => (wallet ? `w:${wallet}` : `ip:${ip ?? "unknown"}`);

const memory = new Map<string, Set<string>>();
const memKey = (key: string, kind: AllowanceKind, period: string) => `${key}|${kind}|${period}`;

function build(used: number, limit: number, period: string, resetsAt: string): Allowance {
  return { used, limit, remaining: Math.max(0, limit - used), resetsAt, period };
}

/**
 * Local development only: SKEPTIC_DEV_UNLIMITED=1 lets every request through without
 * counting it, so the app can be tried freely. Ignored in production builds.
 */
export function devUnlimited(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.SKEPTIC_DEV_UNLIMITED === "1";
}

export async function consume(key: string, kind: AllowanceKind, subject: string, tier: Tier): Promise<Consumed> {
  const { period, resetsAt } = periodOf(kind);
  const limit = limitOf(kind, tier);
  // counted as a free repeat, so nothing is recorded and nothing is released later
  if (devUnlimited()) return { allowed: true, repeat: true, ...build(0, limit, period, resetsAt) };

  if (!hasDatabase()) {
    const k = memKey(key, kind, period);
    const set = memory.get(k) ?? new Set<string>();
    memory.set(k, set);
    if (set.has(subject)) return { allowed: true, repeat: true, ...build(set.size, limit, period, resetsAt) };
    if (set.size >= limit) return { allowed: false, repeat: false, ...build(set.size, limit, period, resetsAt) };
    set.add(subject);
    return { allowed: true, repeat: false, ...build(set.size, limit, period, resetsAt) };
  }

  const t = schema.usageEvents;
  return db().transaction(async (tx) => {
    // one caller's allowance is counted one request at a time
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${key}|${kind}`}))`);
    const where = and(eq(t.key, key), eq(t.kind, kind), eq(t.period, period));
    const [{ n }] = await tx.select({ n: count() }).from(t).where(where);
    const [seen] = await tx.select({ s: t.subject }).from(t).where(and(where, eq(t.subject, subject))).limit(1);
    if (seen) return { allowed: true as const, repeat: true, ...build(n, limit, period, resetsAt) };
    if (n >= limit) return { allowed: false as const, repeat: false as const, ...build(n, limit, period, resetsAt) };
    await tx.insert(t).values({ key, kind, period, subject });
    return { allowed: true as const, repeat: false, ...build(n + 1, limit, period, resetsAt) };
  });
}

/** Gives back a use that consume() counted, when the work then failed. */
export async function release(key: string, kind: AllowanceKind, subject: string, period: string): Promise<void> {
  if (!hasDatabase()) {
    memory.get(memKey(key, kind, period))?.delete(subject);
    return;
  }
  const t = schema.usageEvents;
  await db()
    .delete(t)
    .where(and(eq(t.key, key), eq(t.kind, kind), eq(t.period, period), eq(t.subject, subject)))
    .catch((e) => console.error("allowance release failed", e));
}

export async function peek(key: string, kind: AllowanceKind, tier: Tier): Promise<Allowance> {
  const { period, resetsAt } = periodOf(kind);
  const limit = limitOf(kind, tier);
  if (!hasDatabase()) return build(memory.get(memKey(key, kind, period))?.size ?? 0, limit, period, resetsAt);
  const t = schema.usageEvents;
  const [{ n }] = await db()
    .select({ n: count() })
    .from(t)
    .where(and(eq(t.key, key), eq(t.kind, kind), eq(t.period, period)));
  return build(n, limit, period, resetsAt);
}
