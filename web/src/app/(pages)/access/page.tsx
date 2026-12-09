import type { Metadata } from "next";
import { Container, PageIntro, SectionTitle } from "@/components/PageIntro";
import {
  CREDIT_PACKAGES,
  CREDIT_PRICES,
  TIERS,
  TOKEN,
  discountedPrice,
} from "@/lib/content";

export const metadata: Metadata = { title: "Access" };

const fmt = (n: number) => n.toLocaleString("en-US");

export default function AccessPage() {
  return (
    <Container>
      <PageIntro eyebrow="// Access" title="Free to start. Hold to unlock more.">
        Membership is read from your wallet&apos;s {TOKEN.symbol} balance.
        Holdings are never spent. Premium actions use Intelligence Credits (SC).
      </PageIntro>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {TIERS.map((t) => (
          <div
            key={t.name}
            className="rounded-2xl border border-border bg-surface p-6"
          >
            <h2 className="font-display text-xl font-semibold tracking-[0.06em]">
              {t.name}
            </h2>
            <p className="mt-1 font-mono text-[0.78rem] text-accent">
              {fmt(t.required)} {TOKEN.symbol}
              {t.share ? <span className="text-faint"> · {t.share}</span> : null}
            </p>
            <dl className="mt-6 space-y-2.5 text-[0.92rem]">
              {[
                ["Basic scans", t.scans],
                ["Utility checks", t.checks],
                ["Watchlist", String(t.watchlist)],
                ["Credit discount", `${t.discount}%`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-border pb-2.5 last:border-0">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-mono">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>

      <section className="mt-20 grid gap-10 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <SectionTitle>Credit packages</SectionTitle>
          <p className="mt-3 text-muted">Paid in USDC. Credits are internal usage units, not a tradable token.</p>
          <ul className="mt-6 divide-y divide-border rounded-2xl border border-border bg-surface">
            {CREDIT_PACKAGES.map((p) => (
              <li key={p.name} className="flex justify-between px-5 py-4">
                <span>
                  {p.name} <span className="text-faint">· ${p.usd}</span>
                </span>
                <span className="font-mono">{fmt(p.sc)} SC</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0">
          <SectionTitle>What credits buy</SectionTitle>
          <p className="mt-3 text-muted">
            Cost is shown before every run, with your tier discount applied.
            Failed runs are not charged.
          </p>
          <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-surface">
            <table className="w-full min-w-[34rem] text-[0.92rem]">
              <thead>
                <tr className="border-b border-border font-mono text-[0.7rem] uppercase tracking-[0.06em] text-faint">
                  <th scope="col" className="px-5 py-3 text-left font-normal">Action</th>
                  {TIERS.map((t) => (
                    <th key={t.name} scope="col" className="px-3 py-3 text-right font-normal">
                      {t.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {CREDIT_PRICES.map((c) => (
                  <tr key={c.name}>
                    <th scope="row" className="px-5 py-3.5 text-left font-normal text-muted">
                      {c.name}
                    </th>
                    {TIERS.map((t) => (
                      <td key={t.name} className="px-3 py-3.5 text-right font-mono">
                        {c.sc === 0 ? (
                          <span className="text-faint">free</span>
                        ) : (
                          discountedPrice(c.sc, t.discount)
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 font-mono text-[0.72rem] text-faint">
            Prices in SC. Basic investigation is free within your daily allowance.
          </p>
        </div>
      </section>
    </Container>
  );
}
