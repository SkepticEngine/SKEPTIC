import type { Metadata } from "next";
import { Container, PageIntro, SectionTitle } from "@/components/PageIntro";
import { StatusBadge } from "@/components/StatusBadge";
import { RISK_LEVELS, TOOLS, VERIFICATION_CLASSES } from "@/lib/content";

export const metadata: Metadata = { title: "Tools" };

export default function ToolsPage() {
  return (
    <Container>
      <PageIntro eyebrow="// Tools" title="Four tools. One research trail.">
        Discover a project, investigate its risks, verify its product. Each tool
        shows its real status: if something is not live yet, we say so.
      </PageIntro>

      <div className="divide-y divide-border border-y border-border">
        {TOOLS.map((tool) => (
          <section
            key={tool.id}
            id={tool.id}
            className="grid scroll-mt-28 gap-6 py-12 md:grid-cols-[5rem_1fr_16rem]"
          >
            <p className="font-mono text-[0.9rem] text-accent">{tool.num}</p>
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-[2rem] font-semibold uppercase leading-none tracking-[0.03em]">
                  {tool.name}
                </h2>
                <StatusBadge status={tool.status}>{tool.statusLabel}</StatusBadge>
              </div>
              <p className="mt-4 text-[1.05rem] text-text">{tool.tagline}</p>
              <p className="mt-3 max-w-2xl text-muted">{tool.description}</p>
            </div>
            <ul className="space-y-2 self-end font-mono text-[0.8rem] text-muted">
              {tool.features.map((f) => (
                <li key={f} className="flex gap-2">
                  <span className="text-accent">›</span>
                  {f}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="mt-20 grid gap-10 md:grid-cols-2">
        <div>
          <SectionTitle>Risk levels</SectionTitle>
          <p className="mt-3 text-muted">
            Investigate classifies detected risk into four levels. Every
            classification is backed by observable evidence.
          </p>
          <ul className="mt-6 space-y-3">
            {RISK_LEVELS.map((r) => (
              <li key={r.label} className="flex items-center gap-3 font-mono text-[0.8rem]">
                <span aria-hidden className="h-2 w-8 rounded-full" style={{ background: r.color }} />
                {r.label}
              </li>
            ))}
          </ul>
          <p className="mt-6 rounded-xl border border-border bg-surface p-4 text-[0.9rem] text-muted">
            A low detected risk does not mean a token is safe.
          </p>
        </div>

        <div>
          <SectionTitle>Verification classes</SectionTitle>
          <p className="mt-3 text-muted">
            Every Proof of Utility result falls into one of five classes. A
            project is never labeled fraudulent just because a test could not run.
          </p>
          <ul className="mt-6 space-y-4">
            {VERIFICATION_CLASSES.map((v) => (
              <li key={v.label} className="flex gap-3">
                <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: v.color }} />
                <div>
                  <p className="font-mono text-[0.8rem]">{v.label}</p>
                  <p className="text-[0.92rem] text-muted">{v.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-20">
        <SectionTitle>What a Live Test report contains</SectionTitle>
        <p className="mt-3 max-w-2xl text-muted">
          Each test is recorded so anyone can check what was tested and how.
        </p>
        <dl className="mt-6 divide-y divide-border rounded-2xl border border-border bg-surface">
          {[
            ["Tested URL", "The exact page that was opened"],
            ["Claim", "What the project says the feature does"],
            ["Interaction", "The safe, predefined action that was performed"],
            ["Result", "What the application did in response"],
            ["Executed", "UTC timestamp of the test"],
            ["Evidence", "Screenshot or execution log"],
            ["Limitations", "What the test does not prove"],
          ].map(([k, v]) => (
            <div key={k} className="grid gap-1 px-5 py-4 sm:grid-cols-[10rem_1fr]">
              <dt className="font-mono text-[0.78rem] uppercase tracking-[0.06em] text-faint">{k}</dt>
              <dd className="text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
    </Container>
  );
}
