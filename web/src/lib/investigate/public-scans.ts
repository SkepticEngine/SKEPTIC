/**
 * Public scan history ("Recently investigated by free users" on the Investigate page).
 *
 * After a basic scan on the FREE tier the token and its result are recorded, with no
 * wallet, IP or user id: the list shows what is being looked at, never who looked.
 * Scans by SKPT holders stay private and are not recorded.
 * Each item also carries how many different users have scanned the token (see `scanners`).
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, hasDatabase, schema } from "../db";
import { riskDrivers, riskScore } from "./score";
import { refOf, type AnyReport } from "./any";
import type { RiskLevel } from "./types";

export type PublicScan = {
  mint: string;
  name: string | null;
  symbol: string | null;
  image: string | null;
  level: RiskLevel;
  score: number;
  scannedAt: string;
  /**
   * Different users who have run a basic scan of this token, all tiers, all time. Counted
   * from the allowance records (one per caller, token and day), so nothing new is stored
   * and only the number leaves the server. A caller is a wallet, or an IP address when
   * not signed in: the same person signed in and out counts twice, people sharing one
   * IP once. Advanced (paid) investigations are not included.
   */
  scanners: number;
};

const LEVELS: RiskLevel[] = ["LOW", "MODERATE", "ELEVATED", "HIGH"];
const CACHE_MS = 20_000;
let cache: { at: number; limit: number; items: PublicScan[] } | null = null;

/** One plain sentence for the result: the finding that drives the level, or that none does. */
export function verdictLine(report: AnyReport): string {
  const drivers = riskDrivers(report);
  if (!drivers.length) return "No risk drivers found in the checks performed";
  const more = drivers.length > 1 ? ` · +${drivers.length - 1} more` : "";
  return `${drivers[0].title}${more}`.slice(0, 140);
}

/** Records a finished free-tier scan. Never throws: the history is not worth failing a scan for. */
export async function recordPublicScan(report: AnyReport): Promise<void> {
  if (!hasDatabase()) return;
  try {
    const image = report.token.image && /^https:\/\//.test(report.token.image) ? report.token.image : null;
    await db()
      .insert(schema.publicScans)
      .values({
        // an EVM token is stored as "<chain>:<address>", so it never clashes with a Solana mint
        mint: refOf(report),
        name: report.token.name?.slice(0, 80) ?? null,
        symbol: report.token.symbol?.slice(0, 24) ?? null,
        image,
        level: report.classification.level,
        score: riskScore(report).score,
        line: verdictLine(report),
        priceUsd: report.sections.liquidity.status === "ok" ? report.sections.liquidity.data.priceUsd : null,
      });
    cache = null;
    tokenCount = null;
  } catch (e) {
    console.error("public scan not recorded", e);
  }
}

/** The latest scans, one per token (its most recent result), newest first. */
export async function recentPublicScans(limit = 8): Promise<PublicScan[]> {
  if (!hasDatabase()) return [];
  if (cache && cache.limit >= limit && Date.now() - cache.at < CACHE_MS) return cache.items.slice(0, limit);
  const t = schema.publicScans;
  const rows = await db().select().from(t).orderBy(desc(t.scannedAt)).limit(limit * 8);
  const seen = new Set<string>();
  const items: PublicScan[] = [];
  for (const r of rows) {
    if (seen.has(r.mint) || !LEVELS.includes(r.level as RiskLevel)) continue;
    seen.add(r.mint);
    items.push({
      mint: r.mint,
      name: r.name,
      symbol: r.symbol,
      image: r.image,
      level: r.level as RiskLevel,
      score: r.score,
      scannedAt: r.scannedAt.toISOString(),
      scanners: 0,
    });
    if (items.length >= limit) break;
  }
  if (items.length) {
    const u = schema.usageEvents;
    const counts = await db()
      .select({ mint: u.subject, n: sql<number>`count(distinct ${u.key})::int` })
      .from(u)
      .where(and(eq(u.kind, "scan"), inArray(u.subject, items.map((i) => i.mint))))
      .groupBy(u.subject);
    const by = new Map(counts.map((c) => [c.mint, Number(c.n)]));
    for (const i of items) i.scanners = by.get(i.mint) ?? 0;
  }
  cache = { at: Date.now(), limit, items };
  return items;
}

let tokenCount: { at: number; n: number } | null = null;

/** How many different tokens free users have investigated (each token counts once). */
export async function investigatedTokenCount(): Promise<number> {
  if (!hasDatabase()) return 0;
  if (tokenCount && Date.now() - tokenCount.at < CACHE_MS) return tokenCount.n;
  const t = schema.publicScans;
  const [row] = await db()
    .select({ n: sql<number>`count(distinct ${t.mint})::int` })
    .from(t);
  tokenCount = { at: Date.now(), n: Number(row?.n ?? 0) };
  return tokenCount.n;
}

/** The latest public scan of a token, as shown on its Discover row. */
export type ScanVerdict = {
  level: RiskLevel;
  score: number;
  line: string | null;
  priceUsd: number | null;
  scannedAt: string;
};

/** Latest public scan per mint (one query for the whole list). Mints never scanned are absent. */
export async function latestScansFor(mints: string[]): Promise<Map<string, ScanVerdict>> {
  const out = new Map<string, ScanVerdict>();
  if (!mints.length || !hasDatabase()) return out;
  const t = schema.publicScans;
  const rows = await db()
    .selectDistinctOn([t.mint])
    .from(t)
    .where(inArray(t.mint, mints))
    .orderBy(t.mint, desc(t.scannedAt));
  for (const r of rows) {
    if (!LEVELS.includes(r.level as RiskLevel)) continue;
    out.set(r.mint, { level: r.level as RiskLevel, score: r.score, line: r.line, priceUsd: r.priceUsd, scannedAt: r.scannedAt.toISOString() });
  }
  return out;
}
