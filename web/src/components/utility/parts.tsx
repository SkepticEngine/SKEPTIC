import type { Evidence } from "@/lib/utility/types";
import { artifactHref, safeHref } from "./classes";

/** Card in the style of the landing page "Live Test Report". */
export function ReportCard({
  title,
  sub,
  badge,
  children,
  id,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  badge?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="overflow-hidden rounded-[14px] border border-border bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-[22px]">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold leading-tight">{title}</h2>
          {sub && <small className="mt-0.5 block break-all font-mono text-[0.75rem] text-faint">{sub}</small>}
        </div>
        {badge}
      </header>
      {children}
    </section>
  );
}

export function Rows({ children }: { children: React.ReactNode }) {
  return <dl>{children}</dl>;
}

export function Row({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  return (
    <div className="grid gap-1 border-b border-border px-4 py-3 text-[0.875rem] sm:grid-cols-[150px_1fr] sm:gap-0 sm:px-[22px]">
      <dt className="pt-0.5 font-mono text-[0.75rem] text-faint">{label}</dt>
      <dd className={`min-w-0 break-words ${mono ? "font-mono text-[0.8125rem]" : ""}`}>{children}</dd>
    </div>
  );
}

/** Yellow-edged limitation box, as on the landing page. */
export function Limitation({ title = "Limitation", children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="mx-4 my-4 border-l-2 border-[var(--risk-moderate)] bg-[rgba(234,179,8,0.06)] px-3.5 py-3 text-[0.8125rem] text-muted sm:mx-[22px]">
      <b className="text-text">{title}:</b> {children}
    </div>
  );
}

export function StatusPill({ label, color }: { label: string; color: string }) {
  return (
    <span
      className="inline-flex items-center gap-2 rounded-full border bg-surface-2 px-2.5 py-0.5 font-mono text-[0.65rem] uppercase tracking-[0.06em]"
      style={{ borderColor: `color-mix(in srgb, ${color} 45%, transparent)`, color }}
    >
      <span aria-hidden className="size-1.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

export function EvidenceLinks({ evidence }: { evidence: Evidence[] }) {
  if (!evidence.length) return <span className="text-faint">No evidence link recorded.</span>;
  return (
    <ul className="flex flex-col gap-1">
      {evidence.map((e, i) => {
        const href = artifactHref(e.url) ?? safeHref(e.url);
        return (
          <li key={`${e.url}-${i}`} className="min-w-0 text-[0.8125rem]">
            <span className="text-muted">{e.label}: </span>
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="break-all font-mono text-[0.75rem] text-text underline decoration-border-strong underline-offset-2 hover:decoration-accent"
              >
                {e.url}
              </a>
            ) : (
              <span className="break-all font-mono text-[0.75rem]">{e.url}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
