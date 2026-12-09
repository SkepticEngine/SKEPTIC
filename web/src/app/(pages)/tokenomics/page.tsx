import type { Metadata } from "next";
import { Container, PageIntro, SectionTitle } from "@/components/PageIntro";
import { LOCK_DISCLOSURE, TOKEN } from "@/lib/content";

export const metadata: Metadata = { title: "Tokenomics" };

const fmt = (n: number) => n.toLocaleString("en-US");

export default function TokenomicsPage() {
  const locked = TOKEN.totalSupply * 0.3;
  const pub = TOKEN.totalSupply * 0.7;

  return (
    <Container>
      <PageIntro eyebrow="// Tokenomics" title={`$${TOKEN.symbol}, on the record.`}>
        One token on {TOKEN.chain}. Two allocations. Every lock detail is
        published, and each row below becomes an on-chain link at launch.
      </PageIntro>

      <div
        className="flex h-16 overflow-hidden rounded-xl border border-border font-mono text-[0.75rem]"
        role="img"
        aria-label="Allocation: 30% locked for one year, 70% public distribution and liquidity"
      >
        <div className="flex basis-[30%] items-center justify-center bg-accent-dim text-accent">
          30% LOCKED
        </div>
        <div className="flex basis-[70%] items-center justify-center border-l border-border bg-surface text-muted">
          70% PUBLIC & LIQUIDITY
        </div>
      </div>

      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        <dl className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {[
            ["Total supply", `${fmt(TOKEN.totalSupply)} ${TOKEN.symbol}`],
            ["One-year locked allocation", fmt(locked)],
            ["Public distribution & liquidity", fmt(pub)],
            ["Lock period", "12 months"],
            ["Contract address", TOKEN.contractAddress ?? "Announced at launch"],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap justify-between gap-2 px-5 py-4">
              <dt className="text-muted">{k}</dt>
              <dd className="font-mono">{v}</dd>
            </div>
          ))}
        </dl>

        <div>
          <SectionTitle>Lock disclosure</SectionTitle>
          <ul className="mt-5 divide-y divide-border rounded-2xl border border-border bg-surface">
            {LOCK_DISCLOSURE.map((row) => (
              <li key={row} className="flex justify-between gap-4 px-5 py-3.5">
                <span className="text-muted">{row}</span>
                <span className="font-mono text-[0.8rem] text-faint">Published at launch</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <section className="mt-20 max-w-3xl">
        <SectionTitle>What holding {TOKEN.symbol} does</SectionTitle>
        <ul className="mt-6 space-y-4 text-muted">
          <li><span className="text-text">Membership access.</span> Eligible holdings unlock higher tiers.</li>
          <li><span className="text-text">Higher usage limits.</span> More investigations and utility checks.</li>
          <li><span className="text-text">Expanded intelligence.</span> Deeper Dev DNA, Shadow Holders and discovery.</li>
          <li><span className="text-text">Credit discounts.</span> Up to 20% off premium actions.</li>
        </ul>
        <p className="mt-8 rounded-xl border border-border bg-surface p-5 text-[0.9rem] text-muted">
          {TOKEN.symbol} does not guarantee investment returns or a share of
          platform revenue. The lock does not guarantee price stability.
        </p>
      </section>
    </Container>
  );
}
