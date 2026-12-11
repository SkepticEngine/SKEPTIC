/**
 * Per-caller request limits for the endpoints that cost real money or time (RPC
 * credits, AI calls, browser runs). These are abuse limits, the same for everyone;
 * per-tier quotas come with membership.
 *
 * Fixed windows counted in Postgres (`rate_limits`), so every server instance shares
 * them. Without a database the counters live in this process's memory. If the counter
 * store fails, requests are let through: a broken limiter must not take the app down.
 */
import { sql } from "drizzle-orm";
import { jsonError } from "../auth/request";
import { db, hasDatabase, schema } from "../db";
import { audit } from "./audit";
import { clientIp } from "./client";

type Rule = { limit: number; windowSec: number; what: string };

export const RULES = {
  investigate: { limit: 30, windowSec: 600, what: "investigations" },
  "site-lookup": { limit: 20, windowSec: 600, what: "website lookups" },
  chart: { limit: 60, windowSec: 600, what: "price chart loads" },
  "dev-dna": { limit: 30, windowSec: 600, what: "DEV DNA lookups" },
  "shadow-holders": { limit: 30, windowSec: 600, what: "holder analyses" },
  discover: { limit: 120, windowSec: 600, what: "Discover refreshes" },
  verify: { limit: 10, windowSec: 3600, what: "utility checks" },
  "live-test": { limit: 5, windowSec: 3600, what: "Live Tests" },
  "watchlist-refresh": { limit: 30, windowSec: 600, what: "watchlist refreshes" },
  saved: { limit: 60, windowSec: 60, what: "changes to your saved research" },
  "auth-nonce": { limit: 20, windowSec: 600, what: "sign-in attempts" },
  "membership-refresh": { limit: 10, windowSec: 600, what: "SKPT balance re-checks" },
  payments: { limit: 30, windowSec: 600, what: "payment requests" },
  combined: { limit: 5, windowSec: 3600, what: "Combined Intelligence Reports" },
} satisfies Record<string, Rule>;

export type Bucket = keyof typeof RULES;

const memory = new Map<string, number>();

async function count(bucket: Bucket, key: string, windowStart: Date): Promise<number> {
  if (!hasDatabase()) {
    const k = `${bucket}|${key}|${windowStart.getTime()}`;
    const n = (memory.get(k) ?? 0) + 1;
    memory.set(k, n);
    if (memory.size > 10_000) {
      const cutoff = Date.now() - 86_400_000;
      for (const old of memory.keys()) if (Number(old.split("|")[2]) < cutoff) memory.delete(old);
    }
    return n;
  }
  const t = schema.rateLimits;
  const [row] = await db()
    .insert(t)
    .values({ bucket, key, windowStart, count: 1 })
    .onConflictDoUpdate({ target: [t.bucket, t.key, t.windowStart], set: { count: sql`${t.count} + 1` } })
    .returning({ count: t.count });
  // now and then, drop windows that ended long ago
  if (Math.random() < 0.01) {
    void db()
      .delete(t)
      .where(sql`${t.windowStart} < now() - interval '2 days'`)
      .catch(() => {});
  }
  return row?.count ?? 1;
}

/**
 * Counts this request against `bucket` and returns a 429 response once the caller is
 * over the limit, or null to go ahead. Signed-in callers are counted by wallet,
 * everyone else by IP.
 */
export async function rateLimit(request: Request, bucket: Bucket, wallet?: string | null): Promise<Response | null> {
  const rule: Rule = RULES[bucket];
  const ip = clientIp(request);
  const key = wallet ? `w:${wallet}` : `ip:${ip ?? "unknown"}`;
  const windowMs = rule.windowSec * 1000;
  const start = Math.floor(Date.now() / windowMs) * windowMs;

  let used: number;
  try {
    used = await count(bucket, key, new Date(start));
  } catch (e) {
    console.error("rate limiter unavailable, letting the request through", bucket, e);
    return null;
  }
  if (used <= rule.limit) return null;

  const retryAfter = Math.max(1, Math.ceil((start + windowMs - Date.now()) / 1000));
  // log the first refusal of a window only, so a flood does not flood the log
  if (used === rule.limit + 1) audit(request, { action: "rate_limited", wallet, target: bucket, outcome: "denied", meta: { limit: rule.limit, windowSec: rule.windowSec } });

  const res = jsonError(
    429,
    "rate_limited",
    `Too many ${rule.what}: the limit is ${rule.limit} per ${humanWindow(rule.windowSec)}. Try again in ${humanWait(retryAfter)}.`,
  );
  res.headers.set("retry-after", String(retryAfter));
  return res;
}

function humanWindow(sec: number): string {
  if (sec % 3600 === 0) return sec === 3600 ? "hour" : `${sec / 3600} hours`;
  if (sec % 60 === 0) return sec === 60 ? "minute" : `${sec / 60} minutes`;
  return `${sec} seconds`;
}

function humanWait(sec: number): string {
  if (sec < 60) return `${sec} second${sec === 1 ? "" : "s"}`;
  const m = Math.ceil(sec / 60);
  return `${m} minute${m === 1 ? "" : "s"}`;
}
