"use client";

import { useState } from "react";
import type { ConcentrationLevel } from "@/lib/investigate/concentration";
import type { Evidence, Severity } from "@/lib/investigate/types";
import { safeHref, short, solscan } from "./format";

/* Shared building blocks for the Investigate report (DESIGN-BRIEF §4). */

const SPAN = {
  4: "min-[1100px]:col-span-4",
  5: "min-[1100px]:col-span-5",
  6: "min-[1100px]:col-span-6",
  7: "min-[1100px]:col-span-7",
  8: "min-[1100px]:col-span-8",
  12: "",
} as const;

/** Card in the 12-column grid. Below 1100px every card is full width. */
export function Card({
  span = 12,
  title,
  action,
  children,
  id,
  busy,
}: {
  span?: keyof typeof SPAN;
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
  busy?: boolean;
}) {
  return (
    <section
      id={id}
      aria-busy={busy || undefined}
      className={`col-span-12 min-w-0 rounded-[14px] border border-border bg-surface p-5 ${SPAN[span]}`}
    >
      {(title || action) && (
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
          {title && <h3 className="font-display text-base font-semibold">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-12 gap-3.5">{children}</div>;
}

/** Label left, mono value right. `tone` colours the value; the text itself always carries the meaning. */
export function KV({ rows }: { rows: { k: React.ReactNode; v: React.ReactNode; tone?: Tone; title?: string }[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,1fr)_auto] text-[0.875rem]">
      {rows.map((r, i) => (
        <div key={i} className="contents">
          <dt className={`py-2 pr-3 text-muted ${i < rows.length - 1 ? "border-b border-dashed border-border" : ""}`}>{r.k}</dt>
          <dd
            title={r.title}
            className={`py-2 text-right font-mono ${TONE[r.tone ?? "plain"]} ${i < rows.length - 1 ? "border-b border-dashed border-border" : ""}`}
          >
            {r.v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export type Tone = "plain" | "ok" | "warn" | "bad" | "faint";
const TONE: Record<Tone, string> = {
  plain: "text-text",
  ok: "text-[var(--risk-low)]",
  warn: "text-[var(--risk-moderate)]",
  bad: "text-[var(--risk-high)]",
  faint: "text-faint",
};

/** Bar colour for a holder concentration level ("ok" is muted: nothing to flag). */
export const CONCENTRATION_COLOR: Record<ConcentrationLevel, string> = {
  elevated: "var(--risk-elevated)",
  moderate: "var(--risk-moderate)",
  ok: "var(--muted)",
};

/** External evidence link, opened in a new tab. */
export function EvidenceLink({ ev, compact }: { ev: Evidence; compact?: boolean }) {
  return (
    <a
      href={safeHref(ev.url)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-[5px] border border-border px-[7px] py-[3px] font-mono text-[0.6875rem] text-faint transition-colors hover:border-muted hover:text-text"
    >
      {compact ? shortLabel(ev.label) : ev.label} <span aria-hidden>↗</span>
    </a>
  );
}

function shortLabel(label: string): string {
  return label.length > 22 ? `${label.slice(0, 21)}…` : label;
}

const SEVERITY: Record<Severity, { icon: string; cls: string; text: string }> = {
  ok: { icon: "✓", cls: "bg-[rgba(34,197,94,.12)] text-[var(--risk-low)]", text: "Observation" },
  info: { icon: "i", cls: "bg-surface-2 text-muted", text: "Information" },
  moderate: { icon: "!", cls: "bg-[rgba(234,179,8,.12)] text-[var(--risk-moderate)]", text: "Moderate signal" },
  elevated: { icon: "!", cls: "bg-[rgba(249,115,22,.12)] text-[var(--risk-elevated)]", text: "Elevated signal" },
  high: { icon: "✕", cls: "bg-[rgba(239,68,68,.12)] text-[var(--risk-high)]", text: "High signal" },
};

export function SeverityIcon({ severity }: { severity: Severity }) {
  const s = SEVERITY[severity];
  return (
    <span
      role="img"
      aria-label={s.text}
      title={s.text}
      className={`mt-px flex size-5 shrink-0 items-center justify-center rounded-[5px] font-mono text-[0.75rem] font-bold ${s.cls}`}
    >
      {s.icon}
    </span>
  );
}

export function severityText(s: Severity) {
  return SEVERITY[s].text;
}

/** One evidence-backed finding: icon + title + detail + links. */
export function FindingRow({
  severity,
  title,
  detail,
  evidence,
  driver,
}: {
  severity: Severity;
  driver?: boolean;
  title: string;
  detail: string;
  evidence: Evidence[];
}) {
  return (
    <li className="grid grid-cols-[22px_minmax(0,1fr)] gap-x-2.5 border-b border-border py-[11px] last:border-none sm:grid-cols-[22px_minmax(0,1fr)_auto]">
      <SeverityIcon severity={severity} />
      <div className="min-w-0">
        <p className="font-sans font-medium">
          {title}
          {driver && (
            <span className="ml-2 inline-block rounded border border-border-strong px-1.5 py-px align-middle font-mono text-[0.625rem] tracking-[0.06em] text-muted">
              SETS LEVEL
            </span>
          )}
        </p>
        <p className="font-sans text-[0.78rem] text-faint">{detail}</p>
      </div>
      <div className="col-start-2 mt-2 flex flex-wrap content-start items-start gap-1.5 sm:col-start-3 sm:mt-0 sm:max-w-[220px] sm:justify-end">
        {evidence.length ? (
          evidence.map((ev) => <EvidenceLink key={ev.url + ev.label} ev={ev} compact />)
        ) : (
          <span className="font-mono text-[0.6875rem] text-faint">no link</span>
        )}
      </div>
    </li>
  );
}

/** Truncated address + copy button + Solscan link. */
export function AddressChip({
  address,
  href = solscan.account(address),
  head = 4,
  tail = 4,
  label,
}: {
  address: string;
  href?: string | null;
  head?: number;
  tail?: number;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex items-center gap-1.5 font-mono">
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" title={address} className="text-muted underline-offset-2 hover:text-text hover:underline">
          {short(address, head, tail)}
        </a>
      ) : (
        <span title={address} className="text-muted">
          {short(address, head, tail)}
        </span>
      )}
      <button
        type="button"
        aria-label={`Copy ${label ?? "address"}`}
        title="Copy"
        onClick={() => {
          void navigator.clipboard?.writeText(address).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          });
        }}
        className="text-[0.75rem] text-faint transition-colors hover:text-text"
      >
        {copied ? "copied" : "⧉"}
      </button>
    </span>
  );
}

/** Wallet-relationship tag. Every relationship we show is POTENTIAL (DESIGN-BRIEF §1.5). */
export function PotentialTag() {
  return (
    <span className="ml-2 inline-block rounded border border-[rgba(234,179,8,.35)] px-1.5 py-px align-middle font-mono text-[0.625rem] tracking-[0.06em] text-[var(--risk-moderate)]">
      POTENTIAL
    </span>
  );
}

/** A section the API could not fill: show its reason, never placeholder data. */
export function Unavailable({ reason, title = "Not available" }: { reason: string; title?: string }) {
  return (
    <div className="rounded-[10px] border border-dashed border-border-strong bg-surface-2/50 p-3.5">
      <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-faint">{title}</p>
      <p className="mt-1 font-sans text-[0.8125rem] text-muted">{reason}</p>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="font-sans text-[0.8125rem] text-faint">{children}</p>;
}

export function ErrorBox({ title, message, onRetry }: { title: string; message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-[10px] border border-[rgba(239,68,68,.35)] bg-[rgba(239,68,68,.06)] p-3.5">
      <p className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-[var(--risk-high)]">{title}</p>
      <p className="mt-1 font-sans text-[0.8125rem] text-muted">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-[8px] border border-border-strong px-3 py-1.5 text-[0.8125rem] font-semibold transition-colors hover:border-muted"
        >
          Try again
        </button>
      )}
    </div>
  );
}

/** Grey bars while a card loads. */
export function Skeleton({ lines = 4 }: { lines?: number }) {
  return (
    <div className="flex animate-pulse flex-col gap-2.5" aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-3.5 rounded bg-surface-2" style={{ width: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
}

export function LoadingNote({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 font-mono text-[0.6875rem] text-faint">{children}</p>;
}

export function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 font-sans text-[0.75rem] text-faint">{children}</p>;
}
