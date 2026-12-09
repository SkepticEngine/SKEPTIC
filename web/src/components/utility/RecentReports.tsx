import Link from "next/link";
import { evidenceStore, type RecentReport } from "@/lib/utility/storage";
import { utc } from "./classes";
import { VerificationBadge } from "./VerificationBadge";

const SHOWN = 12;

/**
 * "Recent public reports" on /app/verify: the latest report of each checked target,
 * newest first. Reports are public by link already; the list shows what was checked
 * and its result, never who ran it.
 */
export async function RecentReports() {
  let items: RecentReport[] | null;
  try {
    items = await evidenceStore().listRecent(SHOWN);
  } catch (e) {
    console.error("recent utility reports failed", e);
    items = null;
  }
  return (
    <section className="rounded-[14px] border border-border bg-surface">
      <div className="border-b border-border px-4 py-3 sm:px-[22px]">
        <h2 className="font-display text-lg font-semibold">Recent public reports</h2>
        <p className="mt-0.5 text-[0.8125rem] text-muted">
          The latest report for each project checked. Open one to see its evidence and earlier reports.
        </p>
      </div>
      {items === null ? (
        <p className="px-4 py-4 text-[0.8125rem] text-muted sm:px-[22px]">Recent reports are unavailable right now.</p>
      ) : items.length === 0 ? (
        <p className="px-4 py-4 text-[0.8125rem] text-muted sm:px-[22px]">No report has been stored yet.</p>
      ) : (
        <ul>
          {items.map((r) => (
            <li key={r.id} className="border-b border-border last:border-b-0">
              <Link
                href={`/app/verify/${r.id}`}
                className="flex flex-col gap-1.5 px-4 py-3 hover:bg-surface-2 sm:flex-row sm:items-center sm:gap-4 sm:px-[22px]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.875rem] font-medium text-text" title={r.label}>
                    {r.label}
                  </span>
                  <span className="block font-mono text-[0.75rem] text-faint">{utc(r.createdAt)}</span>
                </span>
                <span className="shrink-0">
                  <VerificationBadge label={r.classification} size="sm" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function RecentReportsSkeleton() {
  return (
    <section className="rounded-[14px] border border-border bg-surface px-4 py-3 sm:px-[22px]">
      <h2 className="font-display text-lg font-semibold">Recent public reports</h2>
      <p className="mt-0.5 text-[0.8125rem] text-muted">Loading…</p>
    </section>
  );
}
