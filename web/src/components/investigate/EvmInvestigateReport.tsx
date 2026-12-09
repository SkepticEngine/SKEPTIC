"use client";

import { useEffect, useRef, useState } from "react";
import { useAccess } from "@/components/access/AccessProvider";
import { EVM_CHAINS, type EvmChainId } from "@/lib/chains";
import type { PriceHistory } from "@/lib/investigate/chart";
import type { EvmReport } from "@/lib/investigate/evm/types";
import { riskScore } from "@/lib/investigate/score";
import { AddressForm } from "./AddressForm";
import { EvmContractCard, EvmDeployerCard, EvmHoldersCard, EvmHolderTable, EvmLiquidityCard, EvmSourcesPanel, EvmTransfersCard } from "./evm-sections";
import { InvestigateHero } from "./InvestigateHero";
import { HolderDistribution, KeyFindings, PriceActivity, RiskBreakdown, ScoreHeader } from "./overview";
import { ActivityCard, FindingsCard, LimitationsCard, PoolsTable, SummaryCard } from "./sections";
import { Card, ErrorBox, Grid, Skeleton } from "./ui";
import { useApi } from "./useApi";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "holders", label: "Holders" },
  { id: "contract", label: "Contract & Liquidity" },
  { id: "evidence", label: "Evidence" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const ERROR_TITLE: Record<string, string> = {
  invalid_address: "Not a valid address",
  not_a_mint: "No token contract at this address",
  rpc_unavailable: "The chain could not be read right now",
  feature_disabled: "Only Solana tokens can be investigated right now",
};

/**
 * The Investigate report of an EVM token (Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain, Elysium). Same header, score and
 * findings as Solana; the tabs that need Solana-only engines (Dev DNA, Shadow Holders) are
 * left out, and links go to the token's chain explorer.
 */
export function EvmInvestigateReport({ chain, address }: { chain: EvmChainId; address: string }) {
  const { reload: reloadAccess } = useAccess();
  const report = useApi<EvmReport>(`/api/investigate/${chain}/${address}`);
  useEffect(() => {
    if (report.phase !== "loading") void reloadAccess();
  }, [report.phase, reloadAccess]);
  const ok = report.phase === "ok" ? report.data : null;
  const liq = ok?.sections.liquidity;
  const pool = liq?.status === "ok" ? (liq.data.pairs[0]?.pairAddress ?? null) : null;
  const chart = useApi<PriceHistory>(pool ? `/api/investigate/${address}/chart?pool=${encodeURIComponent(pool)}&chain=${chain}` : null);
  const [tab, setTab] = useState<TabId>("overview");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const name = EVM_CHAINS[chain].name;

  const form = (
    <InvestigateHero asHeading={false} compact>
      <AddressForm key={`${chain}:${address}`} initial={address} compact />
    </InvestigateHero>
  );

  if (report.phase === "error")
    return (
      <>
        {form}
        <ErrorBox
          title={report.error.code === "allowance_used" ? "Today's basic scans are used up" : (ERROR_TITLE[report.error.code] ?? "The investigation could not be completed")}
          message={report.error.message}
          onRetry={["invalid_address", "not_a_mint", "feature_disabled", "allowance_used"].includes(report.error.code) ? undefined : report.retry}
        />
      </>
    );

  if (report.phase === "loading")
    return (
      <>
        {form}
        <div aria-busy="true" aria-live="polite">
          <div className="rounded-[14px] border border-border bg-surface p-[22px]">
            <Skeleton lines={2} />
            <p className="mt-3 font-mono text-[0.6875rem] text-faint">
              Reading the contract, owner powers, a simulated trade, holders, pools and recent transfers on {name}… usually 3–20 seconds.
            </p>
          </div>
          <div className="mt-5">
            <Grid>
              {[7, 5, 4, 4, 4].map((s, i) => (
                <Card key={i} span={s as 4 | 5 | 7}>
                  <Skeleton lines={5} />
                </Card>
              ))}
            </Grid>
          </div>
        </div>
      </>
    );

  const r = report.data;
  const s = r.sections;
  const score = riskScore(r);

  function onKey(e: React.KeyboardEvent, i: number) {
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const j = (next + TABS.length) % TABS.length;
    setTab(TABS[j].id);
    tabRefs.current[j]?.focus();
  }

  return (
    <div className={tab === "overview" ? "fit-screen" : undefined}>
      {form}
      <ScoreHeader report={r} score={score} />
      <div className="mb-2.5 mt-1.5 flex shrink-0 flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-border">
        <div role="tablist" aria-label="Report sections" className="flex min-w-0 gap-0.5 overflow-x-auto overflow-y-hidden">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              id={`tab-${t.id}`}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => onKey(e, i)}
              className={`-mb-px whitespace-nowrap border-b-2 px-3 py-[9px] text-[0.86rem] font-medium transition-colors ${
                tab === t.id ? "border-accent text-text" : "border-transparent text-muted hover:text-text"
              }`}
            >
              {t.label}
              {t.id === "evidence" && (
                <span
                  className={`ml-1.5 inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-px align-[1px] font-mono text-[0.72rem] font-semibold leading-[1.35] ${
                    tab === t.id ? "bg-accent-dim text-text" : "bg-surface-2 text-muted"
                  }`}
                >
                  {r.findings.length}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className={tab === "overview" ? "fit-fill" : undefined}>
        {tab === "overview" ? (
          <div className="fit-rows grid h-full gap-3.5">
            <div className="grid gap-3.5 min-[1100px]:grid-cols-3">
              <RiskBreakdown score={score} onOpen={() => setTab("evidence")} />
              <KeyFindings report={r} onOpen={() => setTab("evidence")} />
              <HolderDistribution report={r} onOpen={() => setTab("holders")} />
            </div>
            <div className="grid gap-3.5 min-[1100px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <PriceActivity report={r} chart={pool ? chart : null} />
              <EvmSourcesPanel report={r} />
            </div>
          </div>
        ) : (
          <Grid>
            {tab === "contract" && (
              <>
                <EvmContractCard chain={chain} address={r.mint} contract={s.contract} span={6} />
                <EvmLiquidityCard chain={chain} liquidity={s.liquidity} span={6} />
                <PoolsTable liquidity={s.liquidity} />
                <EvmDeployerCard chain={chain} deployer={s.deployer} span={6} />
                <EvmTransfersCard chain={chain} activity={s.activity} span={6} />
                <ActivityCard activity={s.activity} span={12} />
              </>
            )}
            {tab === "holders" && (
              <>
                <EvmHoldersCard holders={s.holders} total={r.holderCount} source={r.holderSource} />
                <EvmHolderTable chain={chain} address={r.mint} holders={s.holders} source={r.holderSource} />
              </>
            )}
            {tab === "evidence" && (
              <>
                <FindingsCard findings={r.findings} drivers={r.classification.drivers} span={12} />
                <SummaryCard report={r} />
                <LimitationsCard report={r} />
              </>
            )}
          </Grid>
        )}
      </div>
    </div>
  );
}
