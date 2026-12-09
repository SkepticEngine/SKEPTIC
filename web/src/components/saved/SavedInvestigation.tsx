"use client";

import {
  ActivityCard,
  ContractCard,
  DeployerCard,
  FindingsCard,
  HoldersCard,
  HolderTable,
  LimitationsCard,
  LiquidityCard,
  PoolsTable,
  SummaryCard,
} from "@/components/investigate/sections";
import { RiskBreakdown, ScoreHeader } from "@/components/investigate/overview";
import { riskScore } from "@/lib/investigate/score";
import { AdvancedCard } from "@/components/investigate/AdvancedCard";
import { Grid } from "@/components/investigate/ui";
import type { InvestigationReport } from "@/lib/investigate/types";

/** An Investigate report exactly as it was saved: no live calls, every section on one page. */
export function SavedInvestigation({ report: r }: { report: InvestigationReport }) {
  const s = r.sections;
  const score = riskScore(r);
  return (
    <>
      <ScoreHeader report={r} score={score} />
      <div className="mt-3.5">
        <RiskBreakdown score={score} onOpen={() => document.getElementById("evidence")?.scrollIntoView()} />
      </div>
      <div className="mt-5">
        <Grid>
          <FindingsCard findings={r.findings} drivers={r.classification.drivers} span={12} />
          <SummaryCard report={r} />
          <ContractCard mint={r.mint} contract={s.contract} metadata={s.metadata} span={6} />
          <LiquidityCard liquidity={s.liquidity} supply={r.token.supply} span={6} />
          <PoolsTable liquidity={s.liquidity} />
          {r.advanced && <AdvancedCard report={r} />}
          <HoldersCard holders={s.holders} span={12} total={r.holderCount} />
          <HolderTable holders={s.holders} mint={r.mint} />
          <DeployerCard deployer={s.deployer} span={6} />
          <ActivityCard activity={s.activity} span={6} />
          <LimitationsCard report={r} />
        </Grid>
      </div>
    </>
  );
}
