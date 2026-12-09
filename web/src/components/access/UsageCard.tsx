"use client";

import { MEMBERSHIP_LINKS } from "@/lib/access/config";
import Link from "next/link";
import { TIER_COLOR, useAccess, type AllowanceView } from "./AccessProvider";

function Meter({ label, a }: { label: string; a: AllowanceView }) {
  const pct = a.limit ? Math.min(100, (a.used / a.limit) * 100) : 100;
  return (
    <div>
      <div className="flex justify-between gap-2">
        <span>{label}</span>
        <span className={`font-mono ${a.remaining === 0 ? "text-[var(--risk-high)]" : "text-text"}`}>
          {a.used}/{a.limit}
        </span>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-2">
        <div className={`h-full rounded-full ${a.remaining === 0 ? "bg-[var(--risk-high)]" : "bg-accent"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Sidebar: tier, today's scans, this month's utility checks, credit balance. */
export function UsageCard({ onNavigate }: { onNavigate?: () => void }) {
  const { data } = useAccess();
  return (
    <div className="mt-auto rounded-xl border border-border bg-surface p-3.5 text-[0.75rem] text-muted">
      <div className="flex items-center justify-between">
        <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint">Usage</p>
        {data && <span className={`font-mono text-[0.625rem] tracking-[0.1em] ${TIER_COLOR[data.tier.id]}`}>{data.tier.id}</span>}
      </div>
      {!data ? (
        <p className="mt-1.5">Loading…</p>
      ) : (
        <div className="mt-2.5 flex flex-col gap-2.5">
          <Meter label="Scans today" a={data.usage.scans} />
          <Meter label="Utility checks / month" a={data.usage.utilityChecks} />
          {data.credits && (
            <div className="flex justify-between">
              <span>Credits</span>
              <span className="font-mono text-text">{data.credits.balance} SC</span>
            </div>
          )}
          {MEMBERSHIP_LINKS && (
            <Link href="/app/membership" onClick={onNavigate} className="text-[0.6875rem] text-accent hover:underline">
              {data.signedIn ? "Membership & credits →" : "Sign in for your SKPT tier →"}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
