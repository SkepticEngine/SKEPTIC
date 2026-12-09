"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/app/AuthProvider";
import { SignInFlow } from "@/components/app/SignInFlow";
import type { InvestigationReport } from "@/lib/investigate/types";

/**
 * "Add to watchlist" and "Save to Case Files" for a report. Signed out, it offers the
 * wallet sign-in in place, so nobody loses the report they are looking at.
 */
type Props =
  | { kind: "investigation"; report: InvestigationReport; watch?: { mint: string; label: string | null } }
  | { kind: "utility"; reportId: string; watch?: { mint: string; label: string | null } };

type Op = { state: "idle" | "busy" | "done"; error?: string; caseId?: string };

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.message === "string" ? data.message : `Request failed (${res.status}).`);
  return data;
}

const btn =
  "inline-flex items-center gap-2 rounded-[9px] border px-3.5 py-2 text-[0.8125rem] font-semibold transition-colors disabled:cursor-default disabled:opacity-60";

export function SaveActions(props: Props) {
  const { session } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [watched, setWatched] = useState<boolean | null>(null);
  const [watchOp, setWatchOp] = useState<Op>({ state: "idle" });
  const [caseOp, setCaseOp] = useState<Op>({ state: "idle" });
  const watchMint = props.watch?.mint;

  // Is this token already on the watchlist? (only when signed in)
  useEffect(() => {
    if (!session || !watchMint) return;
    let alive = true;
    send("/api/watchlist", "GET")
      .then((d: { items: { mint: string }[] }) => alive && setWatched(d.items.some((i) => i.mint === watchMint)))
      .catch(() => alive && setWatched(false));
    return () => {
      alive = false;
    };
  }, [session, watchMint]);

  if (!session) {
    return (
      <div className="flex flex-col items-start gap-3">
        <button type="button" onClick={() => setSigningIn((v) => !v)} className={`${btn} border-border text-muted hover:border-muted hover:text-text`}>
          <Star filled={false} /> Sign in to save
        </button>
        {signingIn && (
          <div className="w-full max-w-md rounded-[12px] border border-border bg-surface p-4">
            <p className="mb-3 text-[0.8125rem] text-muted">Sign in with your wallet to keep tokens on a watchlist and save reports to your Case Files.</p>
            <SignInFlow />
          </div>
        )}
      </div>
    );
  }

  async function toggleWatch() {
    if (!props.watch) return;
    setWatchOp({ state: "busy" });
    try {
      if (watched) {
        await send(`/api/watchlist/${encodeURIComponent(props.watch.mint)}`, "DELETE");
        setWatched(false);
      } else {
        await send("/api/watchlist", "POST", { mint: props.watch.mint, label: props.watch.label });
        setWatched(true);
      }
      setWatchOp({ state: "idle" });
    } catch (e) {
      setWatchOp({ state: "idle", error: e instanceof Error ? e.message : "That did not work." });
    }
  }

  async function saveCase() {
    setCaseOp({ state: "busy" });
    try {
      const body = props.kind === "investigation" ? { kind: "investigation", report: props.report } : { kind: "utility", reportId: props.reportId };
      const saved = (await send("/api/case-files", "POST", body)) as { id: string };
      setCaseOp({ state: "done", caseId: saved.id });
    } catch (e) {
      setCaseOp({ state: "idle", error: e instanceof Error ? e.message : "That did not work." });
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2.5">
        {props.watch && (
          <button
            type="button"
            onClick={() => void toggleWatch()}
            disabled={watched === null || watchOp.state === "busy"}
            aria-pressed={!!watched}
            className={`${btn} ${watched ? "border-accent/40 bg-accent-dim text-text" : "border-border text-muted hover:border-muted hover:text-text"}`}
          >
            <Star filled={!!watched} />
            {watchOp.state === "busy" ? "Saving…" : watched ? "On your watchlist" : "Add to watchlist"}
          </button>
        )}
        {caseOp.state === "done" ? (
          <Link href={`/app/case-files/${caseOp.caseId}`} className={`${btn} border-[rgba(34,197,94,.4)] text-text hover:border-[var(--risk-low)]`}>
            <Folder /> Saved · open in Case Files
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => void saveCase()}
            disabled={caseOp.state === "busy"}
            className={`${btn} border-border text-muted hover:border-muted hover:text-text`}
          >
            <Folder /> {caseOp.state === "busy" ? "Saving…" : "Save to Case Files"}
          </button>
        )}
      </div>
      {(watchOp.error || caseOp.error) && (
        <p role="alert" className="text-[0.8125rem] text-[var(--risk-high)]">
          {watchOp.error ?? caseOp.error}
          {watchOp.error?.includes("full") && (
            <>
              {" "}
              <Link href="/app/watchlist" className="underline underline-offset-2">
                Open your watchlist
              </Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}

export function Star({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
    </svg>
  );
}

export function Folder() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M3.5 7.5V18a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5V9a1.5 1.5 0 0 0-1.5-1.5h-7L10 5H5a1.5 1.5 0 0 0-1.5 1.5z" />
    </svg>
  );
}
