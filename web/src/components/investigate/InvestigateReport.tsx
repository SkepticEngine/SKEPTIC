"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAccess } from "@/components/access/AccessProvider";
import { PaidAction } from "@/components/access/PaidAction";
import { usePaid } from "@/components/access/usePaid";
import { PAID_ACTIONS } from "@/lib/access/config";
import type { DevDnaReport } from "@/lib/dev-dna/types";
import type { InvestigationReport } from "@/lib/investigate/types";
import type { ShadowHoldersReport } from "@/lib/shadow-holders/types";
import { AddressForm } from "./AddressForm";
import { DevDnaFull } from "./DevDnaPanel";
import { validateAddress } from "./format";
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
} from "./sections";
import { InvestigateHero } from "./InvestigateHero";
import {
  CaseFilePanel,
  HolderDistribution,
  KeyFindings,
  PriceActivity,
  RelatedIntel,
  RiskBreakdown,
  ScoreHeader,
} from "./overview";
import { riskScore } from "@/lib/investigate/score";
import type { PriceHistory } from "@/lib/investigate/chart";
import { ShadowHoldersFull } from "./ShadowHoldersPanel";
import { SaveActions } from "@/components/saved/SaveActions";
import { useApi } from "./useApi";
import { Card, ErrorBox, Grid, Skeleton } from "./ui";
import { AdvancedCard, PaidNote } from "./AdvancedCard";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "devdna", label: "Dev DNA" },
  { id: "holders", label: "Holders" },
  { id: "contract", label: "Contract & Liquidity" },
  { id: "shadow", label: "Shadow Holders" },
  { id: "evidence", label: "Evidence" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const ERROR_TITLE: Record<string, string> = {
  invalid_address: "Not a valid Solana address",
  not_a_mint: "This address is not a token mint",
  rpc_unavailable: "Solana could not be read right now",
};

/**
 * The Investigate report for one mint. The main report, Dev DNA and Shadow Holders
 * each call their own API, so a slow or failed panel never holds up the rest.
 */
export function InvestigateReport({ mint }: { mint: string }) {
  const formatError = validateAddress(mint);
  const valid = formatError === null;
  const enc = encodeURIComponent(mint);

  const router = useRouter();
  const { data: access, reload: reloadAccess } = useAccess();
  const basic = useApi<InvestigationReport>(
    valid ? `/api/investigate/${enc}` : null,
  );
  // Paid upgrades replace the basic result once the user has confirmed them.
  const advanced = usePaid<
    InvestigationReport & { charge?: { price: number } }
  >();
  const detailedDna = usePaid<DevDnaReport & { charge?: { price: number } }>();
  const expandedShadow = usePaid<
    ShadowHoldersReport & { charge?: { price: number } }
  >();
  const combined = usePaid<{ caseFileId: string }>();
  const report = advanced.state?.phase === "ok" ? advanced.state : basic;
  // a finished basic scan used the allowance: refresh the counters
  useEffect(() => {
    if (basic.phase !== "loading") void reloadAccess();
  }, [basic.phase, reloadAccess]);
  // Panels only make sense for a real mint; stop them once the main report says it is not one.
  const mainRejected =
    report.phase === "error" &&
    (report.error.code === "invalid_address" ||
      report.error.code === "not_a_mint");
  const devDnaBasic = useApi<DevDnaReport>(
    valid && !mainRejected ? `/api/dev-dna/${enc}` : null,
  );
  const shadowBasic = useApi<ShadowHoldersReport>(
    valid && !mainRejected ? `/api/shadow-holders/${enc}` : null,
  );
  const devDna =
    detailedDna.state?.phase === "ok"
      ? { ...detailedDna.state, retry: devDnaBasic.retry }
      : devDnaBasic;
  const shadow =
    expandedShadow.state?.phase === "ok"
      ? { ...expandedShadow.state, retry: shadowBasic.retry }
      : shadowBasic;
  const okReport = report.phase === "ok" ? report.data : null;
  const liq = okReport?.sections.liquidity;
  const pool =
    liq?.status === "ok" ? (liq.data.pairs[0]?.pairAddress ?? null) : null;
  const chart = useApi<PriceHistory>(
    pool
      ? `/api/investigate/${enc}/chart?pool=${encodeURIComponent(pool)}`
      : null,
  );
  const runAdvanced = (key: string) =>
    void advanced.run(`/api/investigate/${enc}?advanced=1`, key);
  const runCombined = async (key: string) => {
    const out = await combined.run("/api/combined", key, {
      method: "POST",
      body: { mint },
    });
    if (out) router.push(`/app/case-files/${out.caseFileId}`);
  };

  const [tab, setTab] = useState<TabId>("overview");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const form = (
    <InvestigateHero asHeading={false} compact>
      <AddressForm key={mint} initial={mint} compact />
    </InvestigateHero>
  );

  if (!valid)
    return (
      <>
        {form}
        <ErrorBox title={ERROR_TITLE.invalid_address} message={formatError} />
      </>
    );

  if (report.phase === "error" && report.error.code === "allowance_used")
    return (
      <>
        {form}
        <ErrorBox
          title="Today's basic scans are used up"
          message={report.error.message}
        />
        {advanced.state?.phase === "error" && (
          <p
            role="alert"
            className="mt-3 text-[0.8125rem] text-[var(--risk-high)]"
          >
            {advanced.state.error.message}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <PaidAction
            service="advanced_investigation"
            label="Run an Advanced Investigation"
            busy={advanced.state?.phase === "loading"}
            onConfirm={runAdvanced}
          />
          <span className="text-[0.75rem] text-faint">
            {PAID_ACTIONS ? "or hold SKPT for a higher daily allowance." : "Holding SKPT gives a higher daily allowance."}
          </span>
        </div>
      </>
    );

  if (report.phase === "error")
    return (
      <>
        {form}
        <ErrorBox
          title={
            ERROR_TITLE[report.error.code] ??
            "The investigation could not be completed"
          }
          message={report.error.message}
          onRetry={
            report.error.code === "invalid_address" ||
            report.error.code === "not_a_mint"
              ? undefined
              : report.retry
          }
        />
        {report.error.code === "not_a_mint" && (
          <p className="mt-3 font-sans text-[0.8125rem] text-muted">
            Investigate reads token mints. A wallet address, a pool address or a
            transaction signature will not work here.
          </p>
        )}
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
              Reading the mint, holders, pools, deployer and recent transactions
              from Solana… usually 5–20 seconds.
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
  const counts: Partial<Record<TabId, number>> = {
    evidence: r.findings.length,
    devdna: devDna.phase === "ok" ? devDna.data.findings.length : undefined,
    shadow: shadow.phase === "ok" ? shadow.data.findings.length : undefined,
  };

  function onKey(e: React.KeyboardEvent, i: number) {
    const next =
      e.key === "ArrowRight"
        ? i + 1
        : e.key === "ArrowLeft"
          ? i - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? TABS.length - 1
              : null;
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
      {[advanced.state, combined.state].map((st, i) =>
        st?.phase === "error" ? (
          <p
            key={i}
            role="alert"
            className="mt-2 text-[0.8125rem] text-[var(--risk-high)]"
          >
            {st.error.message}
          </p>
        ) : null,
      )}
      {combined.state?.phase === "loading" && (
        <p
          className="mt-2 font-mono text-[0.75rem] text-accent"
          aria-live="polite"
        >
          Building the Combined Intelligence Report: every engine at full depth,
          usually 30–90 seconds…
        </p>
      )}

      <div className="mb-2.5 mt-1.5 flex shrink-0 flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-border">
        <div
          role="tablist"
          aria-label="Report sections"
          // scrolls sideways on narrow screens only; the tabs' 1px overlap must not make it scroll up and down
          className="flex min-w-0 gap-0.5 overflow-x-auto overflow-y-hidden"
        >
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
                tab === t.id
                  ? "border-accent text-text"
                  : "border-transparent text-muted hover:text-text"
              }`}
            >
              {t.label}
              {counts[t.id] !== undefined && (
                <span
                  className={`ml-1.5 inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-px align-[1px] font-mono text-[0.72rem] font-semibold leading-[1.35] ${
                    tab === t.id ? "bg-accent-dim text-text" : "bg-surface-2 text-muted"
                  }`}
                >
                  {counts[t.id]}
                </span>
              )}
            </button>
          ))}
        </div>
        {(PAID_ACTIONS || r.advanced) && (
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <span className="mr-1 hidden font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint min-[1500px]:inline">
            Go deeper
          </span>
          {!r.advanced && (
            <PaidAction
              service="advanced_investigation"
              compact
              busy={advanced.state?.phase === "loading"}
              onConfirm={runAdvanced}
            />
          )}
          <PaidAction
            service="combined_report"
            compact
            busy={combined.state?.phase === "loading"}
            onConfirm={(k) => void runCombined(k)}
          />
          {r.advanced && (
            <PaidNote
              what="Advanced Investigation"
              price={
                advanced.state?.phase === "ok"
                  ? advanced.state.data.charge?.price
                  : undefined
              }
            />
          )}
        </div>
        )}
      </div>

      <div
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className={tab === "overview" ? "fit-fill" : undefined}
      >
        {tab === "overview" ? (
          <div className="fit-rows grid h-full gap-3.5">
            <div className="grid gap-3.5 min-[1100px]:grid-cols-3">
              <RiskBreakdown score={score} onOpen={() => setTab("evidence")} />
              <KeyFindings report={r} onOpen={() => setTab("evidence")} />
              <HolderDistribution report={r} onOpen={() => setTab("holders")} />
            </div>
            <div className="grid gap-3.5 min-[1100px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <PriceActivity report={r} chart={pool ? chart : null} />
              <RelatedIntel
                devDna={devDna}
                shadow={shadow}
                openDna={() => setTab("devdna")}
                openShadow={() => setTab("shadow")}
              />
              <CaseFilePanel report={r}>
                <SaveActions
                  kind="investigation"
                  report={r}
                  watch={{
                    mint: r.mint,
                    label: r.token.symbol ? `${r.token.symbol}` : r.token.name,
                  }}
                />
              </CaseFilePanel>
            </div>
          </div>
        ) : (
          <Grid>
            {tab === "contract" && (
              <>
                <ContractCard
                  mint={r.mint}
                  contract={s.contract}
                  metadata={s.metadata}
                  span={6}
                />
                <LiquidityCard liquidity={s.liquidity} supply={r.token.supply} span={6} />
                <PoolsTable liquidity={s.liquidity} />
                <ActivityCard activity={s.activity} span={12} />
              </>
            )}
            {tab === "holders" && (
              <>
                {r.advanced && <AdvancedCard report={r} />}
                <HoldersCard
                  holders={s.holders}
                  span={12}
                  total={r.holderCount}
                />
                <HolderTable holders={s.holders} mint={r.mint} />
              </>
            )}
            {tab === "devdna" && (
              <>
                <DeployerCard deployer={s.deployer} span={12} />
                <UpgradeBar
                  text={
                    detailedDna.state?.phase === "ok"
                      ? `Detailed DEV DNA: the deployer's newest 3,000 transactions were read.`
                      : `Reading the deployer's newest ${(access?.tier.expanded.devDnaPages ?? 5) * 100} transactions on your tier.`
                  }
                  action={
                    detailedDna.state?.phase !== "ok" && (
                      <PaidAction
                        service="detailed_dev_dna"
                        compact
                        align="right"
                        busy={detailedDna.state?.phase === "loading"}
                        onConfirm={(k) =>
                          void detailedDna.run(
                            `/api/dev-dna/${enc}?detailed=1`,
                            k,
                          )
                        }
                      />
                    )
                  }
                  error={
                    detailedDna.state?.phase === "error"
                      ? detailedDna.state.error.message
                      : null
                  }
                />
                <DevDnaFull state={devDna} />
              </>
            )}
            {tab === "shadow" && (
              <>
                <UpgradeBar
                  text={
                    expandedShadow.state?.phase === "ok"
                      ? "Expanded Holder Analysis: the top 40 personal wallets were analysed."
                      : `Analysing the top ${access?.tier.expanded.shadowWallets ?? 15} personal wallets on your tier.`
                  }
                  action={
                    expandedShadow.state?.phase !== "ok" && (
                      <PaidAction
                        service="expanded_holders"
                        compact
                        align="right"
                        busy={expandedShadow.state?.phase === "loading"}
                        onConfirm={(k) =>
                          void expandedShadow.run(
                            `/api/shadow-holders/${enc}?expanded=1`,
                            k,
                          )
                        }
                      />
                    )
                  }
                  error={
                    expandedShadow.state?.phase === "error"
                      ? expandedShadow.state.error.message
                      : null
                  }
                />
                <ShadowHoldersFull state={shadow} />
              </>
            )}
            {tab === "evidence" && (
              <>
                <FindingsCard
                  findings={r.findings}
                  drivers={r.classification.drivers}
                  span={12}
                />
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

function UpgradeBar({
  text,
  action,
  error,
}: {
  text: string;
  action: React.ReactNode;
  error: string | null;
}) {
  return (
    <div className="col-span-12 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-dashed border-border px-4 py-3">
      <p className="text-[0.8125rem] text-muted">{text}</p>
      {action}
      {error && (
        <p
          role="alert"
          className="w-full text-[0.8125rem] text-[var(--risk-high)]"
        >
          {error}
        </p>
      )}
    </div>
  );
}
