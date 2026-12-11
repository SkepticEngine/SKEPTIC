/**
 * Utility evidence for DISCOVER items, read from stored Proof of Utility reports.
 *
 * Only reports whose input included the token mint are matched (target key
 * `mint:<mint>`). A report started from a URL, repo or program alone is not
 * linked to a token here. Signals are copied from the latest report's own
 * observations; nothing is inferred from the token's links.
 *
 * Runs after the feed cache, so a report saved a moment ago shows on the next request.
 */
import { desc, inArray } from "drizzle-orm";
import { db, hasDatabase, schema } from "../db";
import { evidenceStore, targetKey } from "../utility/storage";
import type { Observation, UtilityReport } from "../utility/types";
import { KIND_LABEL } from "../utility/website";
import type { DiscoverItem, UtilityEvidence, UtilitySignal } from "./types";

const APP_REACHABLE = `${KIND_LABEL.app} page reachable`;
const DEMO_REACHABLE = `${KIND_LABEL.demo} page reachable`;
/** github.ts: "Repository <owner/name> is public". */
const REPO_PUBLIC = /^Repository \S+ is public$/;
/** github.ts: "<n>[+] commits in the last <d> days". */
const RECENT_COMMITS = /^\d+\+? commits in the last \d+ days$/;

export const reportUrl = (id: string) => `/app/verify/${id}`;

function supporting(report: UtilityReport, check: "website" | "github", match: (label: string) => boolean): Observation[] {
  return report.checks
    .filter((c) => c.id === check)
    .flatMap((c) => c.observations)
    .filter((o) => o.weight === "supports" && match(o.label));
}

/** The signals one stored report supports. Exported for tests and the CLI. */
export function signalsFromReport(report: UtilityReport): UtilitySignal[] {
  const signals: UtilitySignal[] = [];
  const add = (kind: UtilitySignal["kind"], obs: Observation[]) => {
    if (obs.length) signals.push({ kind, labels: obs.map((o) => o.label), evidence: obs.flatMap((o) => o.evidence) });
  };
  add("public-app", supporting(report, "website", (l) => l === APP_REACHABLE));
  add("demo", supporting(report, "website", (l) => l === DEMO_REACHABLE));
  add("github-repo", supporting(report, "github", (l) => REPO_PUBLIC.test(l)));
  add("recent-activity", supporting(report, "github", (l) => RECENT_COMMITS.test(l)));
  signals.push({
    kind: "verification-report",
    labels: [`Proof of Utility report: ${report.classification.label}`],
    evidence: [{ label: "Proof of Utility report", url: reportUrl(report.id) }],
  });
  return signals;
}

export function utilityFromReport(report: UtilityReport): UtilityEvidence {
  return {
    status: "checked",
    reportId: report.id,
    checkedAt: report.createdAt,
    reportUrl: reportUrl(report.id),
    classification: report.classification.label,
    liveTest: report.liveTest?.result ?? null,
    signals: signalsFromReport(report),
  };
}

const NOT_CHECKED: UtilityEvidence = {
  status: "not_checked",
  reason: "No stored Proof of Utility report for this mint yet.",
};

/** Latest report id per mint. With the database: one query for the whole feed. */
async function latestIds(mints: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!mints.length) return out;
  if (hasDatabase()) {
    const t = schema.utilityReports;
    const keys = mints.map((mint) => targetKey({ input: { mint } }));
    const rows = await db().select({ id: t.id, targetKey: t.targetKey }).from(t).where(inArray(t.targetKey, keys)).orderBy(desc(t.createdAt));
    for (const r of rows) {
      const mint = r.targetKey.slice("mint:".length);
      if (!out.has(mint)) out.set(mint, r.id);
    }
    return out;
  }
  const store = evidenceStore();
  for (const mint of mints) {
    const [latest] = await store.listByTarget(targetKey({ input: { mint } }), 1);
    if (latest) out.set(mint, latest.id);
  }
  return out;
}

async function utilityFor(id: string | undefined): Promise<UtilityEvidence> {
  if (!id) return NOT_CHECKED;
  const report = await evidenceStore().get(id);
  if (!report) return { status: "not_checked", reason: "A Proof of Utility report is indexed for this mint but could not be read." };
  return utilityFromReport(report);
}

/** Replace each item's `utility` with what the latest stored report for its mint shows. */
export async function attachUtility(items: DiscoverItem[]): Promise<DiscoverItem[]> {
  let ids: Map<string, string>;
  try {
    ids = await latestIds(items.map((i) => i.mint));
  } catch {
    return items.map((item) => ({ ...item, utility: { status: "not_checked", reason: "Stored Proof of Utility reports could not be read." } as const }));
  }
  return Promise.all(
    items.map(async (item) => {
      try {
        return { ...item, utility: await utilityFor(ids.get(item.mint)) };
      } catch {
        return { ...item, utility: { status: "not_checked", reason: "Stored Proof of Utility reports could not be read." } as const };
      }
    }),
  );
}
