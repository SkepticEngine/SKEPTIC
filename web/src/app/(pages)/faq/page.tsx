import type { Metadata } from "next";
import { Container, PageIntro } from "@/components/PageIntro";
import { FAQ } from "@/lib/content";

export const metadata: Metadata = { title: "FAQ" };

export default function FaqPage() {
  return (
    <Container>
      <PageIntro eyebrow="// FAQ" title="Questions, answered plainly." />

      <div className="max-w-3xl divide-y divide-border border-y border-border">
        {FAQ.map((f) => (
          <details key={f.q} className="group py-5">
            <summary className="flex items-center justify-between gap-6 text-[1.05rem]">
              {f.q}
              <span
                aria-hidden
                className="faq-plus font-mono text-xl text-accent transition-transform duration-300"
              >
                +
              </span>
            </summary>
            <p className="mt-3 max-w-2xl text-muted">{f.a}</p>
          </details>
        ))}
      </div>

      <p className="mt-12 max-w-3xl rounded-xl border border-border bg-surface p-5 text-[0.9rem] text-muted">
        SKEPTIC provides research tools, not financial advice or investment
        signals. Always do your own research. Crypto assets are volatile and you
        can lose money.
      </p>
    </Container>
  );
}
