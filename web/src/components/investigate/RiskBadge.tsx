import type { RiskLevel } from "@/lib/investigate/types";

/** The four risk levels and their exact labels (DESIGN-BRIEF §3). */
export const RISK: Record<RiskLevel, { label: string; step: number; color: string; border: string; bg: string }> = {
  LOW: { label: "LOW DETECTED RISK", step: 1, color: "var(--risk-low)", border: "rgba(34,197,94,.4)", bg: "rgba(34,197,94,.08)" },
  MODERATE: {
    label: "MODERATE DETECTED RISK",
    step: 2,
    color: "var(--risk-moderate)",
    border: "rgba(234,179,8,.4)",
    bg: "rgba(234,179,8,.08)",
  },
  ELEVATED: {
    label: "ELEVATED DETECTED RISK",
    step: 3,
    color: "var(--risk-elevated)",
    border: "rgba(249,115,22,.4)",
    bg: "rgba(249,115,22,.08)",
  },
  HIGH: { label: "HIGH DETECTED RISK", step: 4, color: "var(--risk-high)", border: "rgba(239,68,68,.4)", bg: "rgba(239,68,68,.08)" },
};

/**
 * Risk level badge + 4-segment scale. The text label always carries the meaning;
 * colour only repeats it. `complete=false` adds an INCOMPLETE tag.
 */
export function RiskBadge({ level, complete = true }: { level: RiskLevel; complete?: boolean }) {
  const r = RISK[level];
  return (
    <div className="flex flex-col items-start gap-2 min-[820px]:items-end">
      <div className="flex flex-wrap items-center gap-2 min-[820px]:justify-end">
        <span
          className="inline-flex items-center gap-2 rounded-[9px] border px-3.5 py-[9px] font-mono text-[0.8125rem] font-medium tracking-[0.05em]"
          style={{ color: r.color, borderColor: r.border, background: r.bg }}
        >
          <i aria-hidden className="size-2 rounded-full" style={{ background: r.color }} />
          {r.label}
        </span>
        {!complete && (
          <span className="rounded-[6px] border border-dashed border-border-strong px-2 py-1 font-mono text-[0.6875rem] tracking-[0.06em] text-muted">
            INCOMPLETE
          </span>
        )}
      </div>
      <div className="flex gap-1" role="img" aria-label={`Risk level ${r.step} of 4`}>
        {[1, 2, 3, 4].map((i) => (
          <i key={i} className="h-1 w-7 rounded-sm" style={{ background: i <= r.step ? r.color : "var(--surface-2)" }} />
        ))}
      </div>
    </div>
  );
}
