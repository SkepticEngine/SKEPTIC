"use client";

import Link from "next/link";
import { AdvancedCard } from "@/components/investigate/AdvancedCard";
import { DevDnaFull } from "@/components/investigate/DevDnaPanel";
import { ShadowHoldersFull } from "@/components/investigate/ShadowHoldersPanel";
import { Card, Grid, Unavailable } from "@/components/investigate/ui";
import { VerificationBadge } from "@/components/utility/VerificationBadge";
import type { CombinedReport } from "@/lib/saved";
import { SavedInvestigation } from "./SavedInvestigation";

const noop = () => {};

function Part({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 flex items-baseline gap-2 font-display text-lg font-semibold">
        <span className="font-mono text-[0.75rem] text-accent">{String(n).padStart(2, "0")}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A Combined Intelligence Report as it was saved: every engine's result for one token. */
export function SavedCombined({ report: r }: { report: CombinedReport }) {
  const dna = r.devDna.status === "ok" ? { phase: "ok" as const, data: r.devDna.data, retry: noop } : null;
  const shadow = r.shadowHolders.status === "ok" ? { phase: "ok" as const, data: r.shadowHolders.data, retry: noop } : null;
  return (
    <>
      <Part n={1} title="Advanced Investigation">
        <SavedInvestigation report={r.investigation} />
        <div className="mt-4">
          <Grid>
            <AdvancedCard report={r.investigation} />
          </Grid>
        </div>
      </Part>

      <Part n={2} title="Detailed DEV DNA">
        <Grid>
          {dna ? (
            <DevDnaFull state={dna} />
          ) : (
            <Card title="Dev DNA">
              <Unavailable reason={(r.devDna as { reason: string }).reason} />
            </Card>
          )}
        </Grid>
      </Part>

      <Part n={3} title="Expanded Holder Analysis">
        <Grid>
          {shadow ? (
            <ShadowHoldersFull state={shadow} />
          ) : (
            <Card title="Shadow Holders">
              <Unavailable reason={(r.shadowHolders as { reason: string }).reason} />
            </Card>
          )}
        </Grid>
      </Part>

      <Part n={4} title="Utility Evidence Review">
        <Grid>
          <Card title="Proof of Utility">
            {r.utility.status === "ok" ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <VerificationBadge label={r.utility.classification} />
                <Link href={`/app/verify/${r.utility.reportId}`} className="text-[0.8125rem] font-semibold text-accent hover:underline">
                  Open the full verification report →
                </Link>
              </div>
            ) : (
              <Unavailable reason={r.utility.reason} />
            )}
          </Card>
        </Grid>
      </Part>
    </>
  );
}
