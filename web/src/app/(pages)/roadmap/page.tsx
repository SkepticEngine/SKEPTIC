import type { Metadata } from "next";
import { Container, PageIntro, SectionTitle } from "@/components/PageIntro";
import { ROADMAP, SHIPPED } from "@/lib/content";

export const metadata: Metadata = { title: "Roadmap" };

export default function RoadmapPage() {
  return (
    <Container>
      <PageIntro eyebrow="// Roadmap" title="Shipped when it works.">
        What SKEPTIC is building now, next and later. Dates are development
        targets and depend on technical readiness. What has actually shipped is
        listed below, with its date.
      </PageIntro>

      <div className="grid gap-8 lg:grid-cols-3">
        {ROADMAP.map((col, i) => (
          <section key={col.stage}>
            <div className="flex items-center gap-3 border-t border-border pt-4">
              <span
                aria-hidden
                className={`size-3 rounded-full border-2 ${i === 0 ? "border-accent bg-accent" : "border-border-strong"}`}
              />
              <h2 className="font-mono text-[0.8rem] tracking-[0.1em]">
                <span className={i === 0 ? "text-accent" : "text-text"}>{col.stage}</span>
                <span className="ml-2 text-faint">{col.note}</span>
              </h2>
            </div>

            <div className="mt-5 space-y-4">
              {col.items.map((item) => (
                <article
                  key={item.name}
                  className={`rounded-2xl border bg-surface p-5 ${i === 0 ? "border-accent/40" : "border-border"}`}
                >
                  <p className="font-mono text-[0.72rem] text-faint">{item.month}</p>
                  <h3 className="mt-1 font-display text-lg font-semibold">{item.name}</h3>
                  <ul className="mt-3 space-y-1.5 text-[0.9rem] text-muted">
                    {item.items.map((x) => (
                      <li key={x} className="flex gap-2">
                        <span className="text-faint">–</span>
                        {x}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section className="mt-20">
        <SectionTitle>Shipped</SectionTitle>
        <p className="mt-3 text-muted">Every release, newest first.</p>
        {SHIPPED.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-border-strong p-8 text-center">
            <p className="font-mono text-[0.8rem] text-faint">Nothing shipped yet.</p>
            <p className="mt-2 text-[0.92rem] text-muted">
              Each release will be listed here with the date it went live.
            </p>
          </div>
        ) : (
          <ul className="mt-6 divide-y divide-border rounded-2xl border border-border bg-surface">
            {SHIPPED.map((s) => (
              <li key={s.date + s.title} className="grid gap-1 px-5 py-4 sm:grid-cols-[8rem_10rem_1fr]">
                <span className="font-mono text-[0.8rem] text-faint">{s.date}</span>
                <span className="font-mono text-[0.8rem] text-accent">{s.product}</span>
                <span>{s.title}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Container>
  );
}
