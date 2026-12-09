export type Status = "live" | "building" | "basic" | "planned";

const STYLES: Record<Status, { dot: string; text: string }> = {
  live: { dot: "bg-[var(--risk-low)]", text: "text-[var(--risk-low)]" },
  building: { dot: "bg-accent", text: "text-accent" },
  basic: { dot: "bg-[var(--risk-moderate)]", text: "text-[var(--risk-moderate)]" },
  planned: { dot: "bg-faint", text: "text-muted" },
};

/** Honest status label. Always text + dot, never color alone. */
export function StatusBadge({
  status,
  children,
}: {
  status: Status;
  children: React.ReactNode;
}) {
  const s = STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-border bg-surface/80 px-3 py-1 font-mono text-[0.7rem] uppercase tracking-[0.08em] ${s.text}`}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${s.dot}`} />
      {children}
    </span>
  );
}
