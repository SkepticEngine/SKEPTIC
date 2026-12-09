"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ago, utc } from "@/components/investigate/format";
import type { CaseKind, CaseSummary } from "@/lib/saved";

const FILTERS: { id: "all" | CaseKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "investigation", label: "Investigations" },
  { id: "utility", label: "Verifications" },
  { id: "combined", label: "Combined" },
];

/** The signed-in wallet's saved reports, newest first. */
export function CaseFilesView() {
  const [items, setItems] = useState<CaseSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | CaseKind>("all");
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/case-files", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.message ?? "Your case files could not be loaded.");
        if (alive) setItems(data.items as CaseSummary[]);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Your case files could not be loaded."));
    return () => {
      alive = false;
    };
  }, []);

  async function remove(id: string) {
    setRemoving(id);
    try {
      const res = await fetch(`/api/case-files/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("It could not be deleted.");
      setItems((list) => (list ?? []).filter((i) => i.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "It could not be deleted.");
    } finally {
      setRemoving(null);
    }
  }

  const shown = (items ?? []).filter((i) => filter === "all" || i.kind === filter);

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Filter case files" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const n = f.id === "all" ? (items?.length ?? 0) : (items ?? []).filter((i) => i.kind === f.id).length;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-full border px-3.5 py-1.5 text-[0.8125rem] transition-colors ${
                filter === f.id ? "border-accent/40 bg-accent-dim text-text" : "border-border text-muted hover:text-text"
              }`}
            >
              {f.label} <span className="font-mono text-[0.6875rem] text-faint">{n}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="rounded-[10px] border border-[rgba(239,68,68,.35)] bg-[rgba(239,68,68,.06)] p-3.5 text-[0.8125rem] text-muted">
          {error}
        </p>
      )}
      {items === null && !error && <p className="font-mono text-[0.75rem] text-faint">Loading your case files…</p>}

      {items && shown.length === 0 && (
        <div className="rounded-[14px] border border-dashed border-border p-6 text-[0.875rem] text-muted">
          {items.length === 0 ? (
            <>
              No saved reports yet. Use <span className="text-text">Save to Case Files</span> on an{" "}
              <Link href="/app/investigate" className="underline underline-offset-2 hover:text-text">
                Investigate
              </Link>{" "}
              or{" "}
              <Link href="/app/verify" className="underline underline-offset-2 hover:text-text">
                Proof of Utility
              </Link>{" "}
              report and it will be kept here.
            </>
          ) : (
            "Nothing saved of this kind yet."
          )}
        </div>
      )}

      {shown.length > 0 && (
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-[14px] border border-border bg-surface">
          {shown.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3.5 sm:px-5">
              <span
                className={`rounded border px-1.5 py-px font-mono text-[0.625rem] uppercase tracking-[0.08em] ${
                  i.kind === "investigation"
                    ? "border-accent/35 text-accent"
                    : i.kind === "combined"
                      ? "border-[rgba(167,139,250,.45)] text-[#a78bfa]"
                      : "border-[rgba(96,165,250,.4)] text-[var(--v-inconclusive)]"
                }`}
              >
                {i.kind === "investigation" ? "Investigation" : i.kind === "combined" ? "Combined" : "Verification"}
              </span>
              <Link href={`/app/case-files/${i.id}`} className="min-w-0 flex-1 truncate font-display text-[1rem] font-semibold hover:text-accent">
                {i.title}
              </Link>
              {i.verdict && <span className="w-full font-mono text-[0.6875rem] uppercase tracking-[0.06em] text-muted sm:w-auto">{i.verdict}</span>}
              <span className="w-full font-mono text-[0.6875rem] text-faint sm:w-auto" title={utc(i.savedAt)}>
                Saved {ago(i.savedAt)}
              </span>
              <button
                type="button"
                onClick={() => void remove(i.id)}
                disabled={removing === i.id}
                className="text-[0.75rem] text-faint transition-colors hover:text-[var(--risk-high)] disabled:opacity-50"
              >
                {removing === i.id ? "Deleting…" : "Delete"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
