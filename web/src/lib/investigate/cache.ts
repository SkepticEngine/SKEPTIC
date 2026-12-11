/**
 * Short-lived cache for basic Investigate reports.
 *
 * Opening the same token again within a minute or two (from Discover, "Recently
 * investigated", a refresh or a shared link) returns the report just built instead of
 * reading Solana again, and requests that arrive while one is running share it. The
 * report keeps its own `generatedAt`, so the page still shows when it was read.
 * A report with the AI summary also answers a request without one.
 *
 * A caller that can live with older data passes `maxAgeMs` (the X bot: many people tag the
 * same token). A report with parts that could not be read is never kept that long.
 *
 * In memory, per server instance; the scan allowance is counted as before.
 */
import { investigate } from "./index";
import type { InvestigationReport } from "./types";

const TTL_MS = 90_000;
const MAX = 300;

type Entry = { at: number; summary: boolean; report: InvestigationReport };
const done = new Map<string, Entry>();
const running = new Map<string, Promise<InvestigationReport>>();

export type CachedReport = { report: InvestigationReport; fresh: boolean };

export async function investigateCached(mint: string, opts: { summary: boolean; maxAgeMs?: number }): Promise<CachedReport> {
  const hit = done.get(mint);
  const maxAge = hit?.report.classification.complete ? (opts.maxAgeMs ?? TTL_MS) : TTL_MS;
  if (hit && Date.now() - hit.at < maxAge && (hit.summary || !opts.summary)) return { report: hit.report, fresh: false };

  const key = `${mint}:${opts.summary ? 1 : 0}`;
  const inflight = running.get(key);
  if (inflight) return { report: await inflight, fresh: false };

  const p = investigate(mint, { summary: opts.summary });
  running.set(key, p);
  try {
    const report = await p;
    if (done.size >= MAX) done.delete(done.keys().next().value as string);
    done.set(mint, { at: Date.now(), summary: opts.summary, report });
    return { report, fresh: true };
  } finally {
    running.delete(key);
  }
}
