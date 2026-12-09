import type { Tile, Tone, UtilityView } from "@/lib/utility/view";
import type { UtilityReport } from "@/lib/utility/types";
import { VerificationBadge } from "./VerificationBadge";

export const TONE: Record<Tone, string> = {
  ok: "var(--risk-low)",
  warn: "var(--risk-moderate)",
  bad: "var(--risk-high)",
  none: "var(--faint)",
};

/** Circle icon: check (ok), exclamation (warn), cross (bad), dash (nothing to check). */
export function ToneIcon({ tone, className = "size-[18px]" }: { tone: Tone; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden className={`shrink-0 ${className}`} style={{ color: TONE[tone] }}>
      <circle cx="10" cy="10" r="8.25" stroke="currentColor" strokeWidth="1.5" />
      {tone === "ok" && <path d="m6.5 10.2 2.3 2.3 4.7-4.9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
      {tone === "warn" && (
        <>
          <path d="M10 5.8v5.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="10" cy="13.9" r="0.95" fill="currentColor" />
        </>
      )}
      {tone === "bad" && <path d="m7.2 7.2 5.6 5.6m0-5.6-5.6 5.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
      {tone === "none" && <path d="M6.8 10h6.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
    </svg>
  );
}

function TileBox({ tile, href }: { tile: Tile; href: string }) {
  return (
    <a
      href={href}
      className="group flex min-w-0 flex-col gap-1.5 rounded-[12px] bg-surface-2 px-3 py-3 sm:px-4 sm:py-3.5 transition-colors hover:bg-[color-mix(in_srgb,var(--surface-2)_80%,white_6%)]"
    >
      <span className="flex items-center gap-2 text-[0.875rem] text-muted">
        <ToneIcon tone={tile.tone} />
        <span className="leading-tight">{tile.label}</span>
      </span>
      <span className="font-display text-[1.25rem] font-semibold sm:text-[1.45rem] leading-tight" style={{ color: TONE[tile.tone] }}>
        {tile.value}
      </span>
      <span className="text-[0.75rem] leading-snug text-faint group-hover:text-muted">{tile.detail}</span>
    </a>
  );
}

function Pill({ label, tone }: { label: string; tone: Tone }) {
  const c = TONE[tone];
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-3 py-1 text-[0.8rem] font-medium"
      style={{ color: c, background: `color-mix(in srgb, ${c} 14%, transparent)` }}
    >
      {label}
    </span>
  );
}

/**
 * The Proof of Utility summary card: the project's main claim, four evidence tiles
 * (website, app or demo, GitHub, real usage) and the SKEPTIC verdict with its confidence.
 * Each tile links to the numbered check below it.
 */
export function ProofCard({ report, view }: { report: UtilityReport; view: UtilityView }) {
  const { claim, tiles, verdict } = view;
  return (
    <section className="rounded-[18px] border border-border bg-surface p-5 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <h2 className="flex items-center gap-2.5 font-display text-[1.05rem] font-semibold uppercase tracking-[0.04em]">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden className="size-6 text-text">
            <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <ellipse cx="12" cy="12" rx="5.5" ry="3.6" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="12" cy="12" r="1.5" fill="currentColor" />
          </svg>
          SKEPTIC / Proof of Utility
        </h2>
        <VerificationBadge label={report.classification.label} size="sm" />
      </header>

      <div className="mt-4">
        <p className="font-mono text-[0.72rem] uppercase tracking-[0.12em] text-faint">Project claim</p>
        {claim ? (
          <div className="mt-1.5 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <h3 className="min-w-0 max-w-[34ch] font-display text-[1.3rem] font-semibold leading-snug">{claim.text}</h3>
            <Pill label={claim.status} tone={claim.tone} />
          </div>
        ) : (
          <p className="mt-1.5 text-[0.95rem] text-muted">No product claim was found on the project website.</p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <TileBox tile={tiles.website} href="#check-1" />
        <TileBox tile={tiles.product} href="#check-2" />
        <TileBox tile={tiles.github} href="#check-3" />
        <TileBox tile={tiles.usage} href="#check-5" />
      </div>

      <div className="mt-5">
        <p className="font-mono text-[0.72rem] uppercase tracking-[0.12em] text-faint">SKEPTIC verdict</p>
        <p className="mt-1.5 font-display text-[1.6rem] font-semibold leading-tight sm:text-[1.85rem]">{verdict.headline}</p>
        <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">{verdict.explanation}</p>
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem]">
          <span className="font-mono text-[0.7rem] uppercase tracking-[0.12em] text-faint">Confidence</span>
          <b className="font-semibold">{verdict.confidence.level}</b>
          <span className="text-faint">· {verdict.confidence.reason}</span>
        </p>
      </div>
    </section>
  );
}
