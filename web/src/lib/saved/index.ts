/**
 * Watchlist and Case Files (spec Part 3: "Research shouldn't disappear after one scan").
 *
 *   Watchlist  — save tokens, manually refresh research (slots per membership tier).
 *   Case Files — save investigation and utility verification reports, view previous
 *                findings, reopen completed investigations.
 *
 * Everything is scoped to the signed-in wallet; callers pass the session address.
 */
import { and, count, desc, eq } from "drizzle-orm";
import type { Tier } from "../access/config";
import { db, schema } from "../db";
import type { DevDnaReport } from "../dev-dna/types";
import type { ShadowHoldersReport } from "../shadow-holders/types";
import { investigate, InvestigateError, isSolanaAddress } from "../investigate";
import { liquidityHeadline } from "../investigate/liquidity";
import type { InvestigationReport } from "../investigate/types";
import { evidenceStore } from "../utility/storage";
import type { UtilityReport } from "../utility/types";

/** A saved report is the report itself; this guards the table against absurd payloads. */
const MAX_REPORT_BYTES = 2_000_000;

export class SavedError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const { users, watchlistItems: w, caseFiles: c } = schema;

/** Records the wallet (first sign-in use) and when it was last active. */
async function touch(wallet: string) {
  const now = new Date();
  await db().insert(users).values({ wallet, lastSeenAt: now }).onConflictDoUpdate({ target: users.wallet, set: { lastSeenAt: now } });
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const tokenLabel = (r: Pick<InvestigationReport, "token" | "mint">) =>
  r.token.symbol ? `$${r.token.symbol}` : (r.token.name ?? short(r.mint));

/* ---------------- watchlist ---------------- */

/** What a refresh found, kept small: enough to compare two refreshes at a glance. */
export type WatchSnapshot = {
  generatedAt: string;
  name: string | null;
  symbol: string | null;
  riskLevel: InvestigationReport["classification"]["level"];
  riskLabel: string;
  /** Pool liquidity in USD; 0 when no pool reports it, null when it could not be read. */
  liquidityUsd: number | null;
  /** True when DexScreener's pool list was full, so the figure is a minimum. Absent in older snapshots. */
  liquidityPartial?: boolean;
  /** What an active pump.fun curve holds, when no pool reports liquidity. Absent in older snapshots. */
  curve?: { amount: number; symbol: string } | null;
  top10Pct: number | null;
  findings: number;
};

export type WatchItem = {
  mint: string;
  label: string | null;
  addedAt: string;
  refreshedAt: string | null;
  snapshot: WatchSnapshot | null;
};

export function snapshotOf(r: InvestigationReport): WatchSnapshot {
  const l = r.sections.liquidity;
  const h = r.sections.holders;
  const head = l.status === "ok" ? liquidityHeadline(l.data) : null;
  return {
    generatedAt: r.generatedAt,
    name: r.token.name,
    symbol: r.token.symbol,
    riskLevel: r.classification.level,
    riskLabel: r.classification.label,
    liquidityUsd: head === null ? null : head.kind === "pools" ? head.usd : 0,
    liquidityPartial: head?.kind === "pools" && head.partial,
    curve: head?.kind === "curve" ? { amount: head.amount, symbol: head.symbol } : null,
    top10Pct: h.status === "ok" ? h.data.top10WalletsPct : null,
    findings: r.findings.length,
  };
}

const toItem = (row: typeof w.$inferSelect): WatchItem => ({
  mint: row.mint,
  label: row.label,
  addedAt: row.addedAt.toISOString(),
  refreshedAt: row.refreshedAt?.toISOString() ?? null,
  snapshot: (row.snapshot as WatchSnapshot | null) ?? null,
});

export async function listWatchlist(wallet: string, tier: Tier): Promise<{ items: WatchItem[]; limit: number; tier: string }> {
  const rows = await db().select().from(w).where(eq(w.wallet, wallet)).orderBy(desc(w.addedAt));
  return { items: rows.map(toItem), limit: tier.watchlist, tier: tier.id };
}

export async function isWatched(wallet: string, mint: string): Promise<boolean> {
  const [row] = await db()
    .select({ id: w.id })
    .from(w)
    .where(and(eq(w.wallet, wallet), eq(w.mint, mint)))
    .limit(1);
  return !!row;
}

/** Adds a token. Adding one that is already there is not an error. */
export async function addToWatchlist(wallet: string, mint: string, label: string | null | undefined, tier: Tier): Promise<WatchItem> {
  if (!isSolanaAddress(mint)) throw new SavedError("invalid_address", "That is not a valid Solana address.", 400);
  await touch(wallet);
  const [existing] = await db()
    .select()
    .from(w)
    .where(and(eq(w.wallet, wallet), eq(w.mint, mint)))
    .limit(1);
  if (existing) return toItem(existing);
  const [{ n }] = await db().select({ n: count() }).from(w).where(eq(w.wallet, wallet));
  if (n >= tier.watchlist)
    throw new SavedError(
      "watchlist_full",
      `Your watchlist is full (${tier.watchlist} tokens on the ${tier.id} tier). Remove a token to add another${tier.id === "INVESTIGATOR" ? "" : ", or hold more SKPT for more slots"}.`,
      409,
    );
  const [row] = await db()
    .insert(w)
    .values({ wallet, mint, label: label?.slice(0, 80) || null })
    .onConflictDoNothing()
    .returning();
  if (row) return toItem(row);
  // a parallel request added it first
  const [again] = await db()
    .select()
    .from(w)
    .where(and(eq(w.wallet, wallet), eq(w.mint, mint)))
    .limit(1);
  return toItem(again);
}

export async function removeFromWatchlist(wallet: string, mint: string): Promise<void> {
  await db().delete(w).where(and(eq(w.wallet, wallet), eq(w.mint, mint)));
}

/** Manual refresh: runs Investigate again (without the AI summary) and keeps the result. */
export async function refreshWatchItem(wallet: string, mint: string): Promise<WatchItem> {
  const [row] = await db()
    .select()
    .from(w)
    .where(and(eq(w.wallet, wallet), eq(w.mint, mint)))
    .limit(1);
  if (!row) throw new SavedError("not_found", "That token is not on your watchlist.", 404);
  let report: InvestigationReport;
  try {
    report = await investigate(mint, { summary: false });
  } catch (e) {
    if (e instanceof InvestigateError) throw new SavedError(e.code, e.message, e.status);
    throw e;
  }
  const snapshot = snapshotOf(report);
  const [updated] = await db()
    .update(w)
    .set({ snapshot, refreshedAt: new Date(), label: tokenLabel(report) })
    .where(eq(w.id, row.id))
    .returning();
  return toItem(updated);
}

/* ---------------- case files ---------------- */

export type CaseKind = "investigation" | "utility" | "combined";

/** A Combined Intelligence Report: every engine's result for one token, saved together. */
export type CombinedReport = {
  version: 1;
  kind: "combined";
  mint: string;
  generatedAt: string;
  investigation: InvestigationReport;
  devDna: { status: "ok"; data: DevDnaReport } | { status: "unavailable"; reason: string };
  shadowHolders: { status: "ok"; data: ShadowHoldersReport } | { status: "unavailable"; reason: string };
  utility: { status: "ok"; reportId: string; classification: string } | { status: "unavailable"; reason: string };
};

export type CaseSummary = {
  id: string;
  kind: CaseKind;
  target: string;
  title: string;
  verdict: string | null;
  savedAt: string;
};

export type CaseFile = CaseSummary & {
  reportId: string | null;
  report: InvestigationReport | UtilityReport | CombinedReport;
};

const toSummary = (row: Pick<typeof c.$inferSelect, "id" | "kind" | "target" | "title" | "verdict" | "savedAt">): CaseSummary => ({
  id: row.id,
  kind: row.kind as CaseKind,
  target: row.target,
  title: row.title,
  verdict: row.verdict,
  savedAt: row.savedAt.toISOString(),
});

export async function listCaseFiles(wallet: string, target?: string): Promise<CaseSummary[]> {
  const rows = await db()
    .select({ id: c.id, kind: c.kind, target: c.target, title: c.title, verdict: c.verdict, savedAt: c.savedAt })
    .from(c)
    .where(target ? and(eq(c.wallet, wallet), eq(c.target, target)) : eq(c.wallet, wallet))
    .orderBy(desc(c.savedAt))
    .limit(500);
  return rows.map(toSummary);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getCaseFile(wallet: string, id: string): Promise<CaseFile | null> {
  if (!UUID.test(id)) return null;
  const [row] = await db()
    .select()
    .from(c)
    .where(and(eq(c.wallet, wallet), eq(c.id, id)))
    .limit(1);
  if (!row) return null;
  return { ...toSummary(row), reportId: row.reportId, report: row.report as CaseFile["report"] };
}

export async function deleteCaseFile(wallet: string, id: string): Promise<void> {
  if (!UUID.test(id)) return;
  await db().delete(c).where(and(eq(c.wallet, wallet), eq(c.id, id)));
}

async function checkCaseRoom(wallet: string, tier: Tier) {
  const [{ n }] = await db().select({ n: count() }).from(c).where(eq(c.wallet, wallet));
  if (n >= tier.caseFiles)
    throw new SavedError(
      "case_files_full",
      `You have ${n} saved reports, the most the ${tier.id} tier keeps (${tier.caseFiles}). Delete one to save another.`,
      409,
    );
}

/**
 * Saves an Investigate report as the user saw it. The report comes from the browser
 * (it already holds the full report, AI summary included); it is checked for shape and
 * size and is only ever shown back to the same wallet.
 */
export async function saveInvestigation(wallet: string, report: unknown, tier: Tier): Promise<CaseSummary> {
  const r = report as InvestigationReport | null;
  if (
    !r ||
    r.version !== 1 ||
    typeof r.mint !== "string" ||
    !isSolanaAddress(r.mint) ||
    !r.classification?.label ||
    !r.sections ||
    !Array.isArray(r.findings)
  )
    throw new SavedError("invalid_report", "That is not an Investigate report.", 400);
  if (JSON.stringify(r).length > MAX_REPORT_BYTES) throw new SavedError("too_large", "That report is too large to save.", 413);
  await touch(wallet);
  await checkCaseRoom(wallet, tier);
  const [row] = await db()
    .insert(c)
    .values({ wallet, kind: "investigation", target: r.mint, title: tokenLabel(r), verdict: r.classification.label, report: r })
    .returning();
  return toSummary(row);
}

/** Saves a stored Proof of Utility report, read from the server's own store (not the browser). */
export async function saveUtility(wallet: string, reportId: string, tier: Tier): Promise<CaseSummary> {
  const report = await evidenceStore().get(reportId);
  if (!report) throw new SavedError("not_found", "That verification report was not found.", 404);
  const i = report.input;
  const target = i.mint ?? i.url ?? i.github ?? i.programId ?? report.id;
  const title = i.mint ? short(i.mint) : (i.url ?? i.github ?? i.programId ?? report.id).replace(/^https?:\/\//, "");
  await touch(wallet);
  await checkCaseRoom(wallet, tier);
  const [row] = await db()
    .insert(c)
    .values({ wallet, kind: "utility", target, title, verdict: report.classification.label, report, reportId: report.id })
    .returning();
  return toSummary(row);
}

/** Saves a Combined Intelligence Report produced on the server (never from the browser). */
export async function saveCombined(wallet: string, report: CombinedReport, tier: Tier): Promise<CaseSummary> {
  await touch(wallet);
  await checkCaseRoom(wallet, tier);
  const r = report.investigation;
  const [row] = await db()
    .insert(c)
    .values({
      wallet,
      kind: "combined",
      target: report.mint,
      title: tokenLabel(r),
      verdict: r.classification.label,
      report,
      reportId: report.utility.status === "ok" ? report.utility.reportId : null,
    })
    .returning();
  return toSummary(row);
}

/** Room left for one more Case File (combined reports check before they spend credits). */
export async function assertCaseRoom(wallet: string, tier: Tier): Promise<void> {
  await checkCaseRoom(wallet, tier);
}
