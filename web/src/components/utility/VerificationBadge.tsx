import { CLASSES, classOf } from "./classes";

/** Overall Proof of Utility classification. Always the exact text label; colour is a second cue. */
export function VerificationBadge({ label, size = "md" }: { label: string; size?: "sm" | "md" }) {
  const c = classOf(label);
  const color = c?.color ?? "var(--faint)";
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border bg-surface-2 font-mono uppercase tracking-[0.06em] ${
        size === "sm" ? "px-2.5 py-0.5 text-[0.65rem]" : "px-3 py-1 text-[0.72rem]"
      }`}
      style={{ borderColor: `color-mix(in srgb, ${color} 45%, transparent)`, color }}
    >
      <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

/** The five classes with their meanings; the current one is marked. */
export function ClassificationLegend({ current }: { current?: string }) {
  return (
    <ul className="flex flex-col gap-2">
      {CLASSES.map((c) => {
        const on = c.label === current;
        return (
          <li
            key={c.label}
            className={`flex items-start gap-3 rounded-[10px] border px-3.5 py-2.5 ${
              on ? "border-border-strong bg-surface-2" : "border-border bg-surface"
            }`}
          >
            <i aria-hidden className="mt-[7px] size-2.5 shrink-0 rounded-[2px]" style={{ background: c.color }} />
            <div className="min-w-0">
              <b className="font-mono text-[0.75rem] tracking-[0.04em]">
                {c.label}
                {on && <span className="ml-2 text-faint">← this report</span>}
              </b>
              <span className="block text-[0.8125rem] text-muted">{c.meaning}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
