import { Suspense } from "react";
import { PageHero } from "@/components/app/PageHero";
import { RunCheckForm } from "@/components/utility/RunCheckForm";
import { RecentReports, RecentReportsSkeleton } from "@/components/utility/RecentReports";
import { ClassificationLegend } from "@/components/utility/VerificationBadge";
import { PAID_ACTIONS } from "@/lib/access/config";

/** Reads `?mint=` (Discover's Verify link) and prefills the form. */
async function PrefilledForm({ searchParams }: { searchParams: PageProps<"/app/verify">["searchParams"] }) {
  const { mint } = await searchParams;
  const value = typeof mint === "string" ? mint.trim().slice(0, 64) : "";
  return <RunCheckForm key={value} initialMint={value} />;
}

export const metadata = { title: "Proof of Utility" };

const SIX: [string, string][] = [
  ["Website Check", "Is the project website reachable, and what does it say about the product?"],
  ["Product Detection", "Looks for an app, demo or documentation that can be opened."],
  ["GitHub Intelligence", "Public repositories and recent development activity."],
  ["Claim Verification", "Compares what the project claims with the evidence found."],
  ["Usage Evidence", `Signs of real use in public data: on-chain program activity${PAID_ACTIONS ? ", a Live Test" : ""}.`],
  ["Utility Verdict", "A conclusion with its evidence and a confidence level."],
];

/**
 * /app/verify: start a Proof of Utility v1 check (A website & app, C GitHub, D on-chain,
 * optionally B Live Test).
 * Not behind the sign-in gate: reports are public and the API route is open. Whether
 * running a check should require sign-in is decided when credits ship.
 */
export default function VerifyPage({ searchParams }: PageProps<"/app/verify">) {
  return (
    <div className="flex flex-col">
      <PageHero
        title="Verify"
        art="/art/verify-hero.webp"
        subtitle="Proof of Utility: does the product behind a token exist? Six checks, from the website to a verdict with its confidence, each result linked to its evidence and limitations."
      />

      <div className="grid gap-5 min-[1100px]:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-5 min-[1100px]:col-span-8">
          <Suspense fallback={<RunCheckForm />}>
            <PrefilledForm searchParams={searchParams} />
          </Suspense>

          <Suspense fallback={<RecentReportsSkeleton />}>
            <RecentReports />
          </Suspense>
        </div>

        <aside className="flex min-w-0 flex-col gap-5 min-[1100px]:col-span-4">
          <section className="rounded-[14px] border border-border bg-surface p-4">
            <h2 className="mb-3 font-display text-lg font-semibold">Six checks</h2>
            <ol className="flex flex-col gap-2.5 text-[0.8125rem]">
              {SIX.map(([name, what], i) => (
                <li key={name} className="flex gap-3">
                  <span className="w-4 shrink-0 font-mono text-accent">{i + 1}</span>
                  <span>
                    <b className="font-semibold text-text">{name}</b>
                    <span className="block text-muted">{what}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
          <section className="rounded-[14px] border border-border bg-surface p-4">
            <h2 className="mb-3 font-display text-lg font-semibold">Five classifications</h2>
            <ClassificationLegend />
          </section>
          <section className="rounded-[14px] border border-border bg-surface p-4 text-[0.8125rem] text-muted">
            <h2 className="mb-1 font-display text-base font-semibold text-text">Live Test (check B)</h2>
            <p>
              {PAID_ACTIONS ? "Optional." : "Not available for new checks yet."} It opens the app in an isolated browser,
              sends one safe test question and records the response, screenshots and an execution log. Supported
              scenario: a public AI chat. Only a passed Live Test can reach FUNCTIONAL EVIDENCE FOUND; without one the
              highest result is PARTIAL EVIDENCE. A test that could not run is INCONCLUSIVE, never a finding of fraud.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
