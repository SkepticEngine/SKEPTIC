"use client";

import type { DevDnaReport } from "@/lib/dev-dna/types";
import { ago, duration, num, short, solscan, utc } from "./format";
import type { ApiState } from "./useApi";
import { AddressChip, Card, EvidenceLink, ErrorBox, FindingRow, KV, LoadingNote, Note, Skeleton, Unavailable } from "./ui";

/* DEV DNA (basic), loaded from GET /api/dev-dna/[mint] on its own. */

type State = ApiState<DevDnaReport> & { retry: () => void };

const RESOLVED: Record<DevDnaReport["subject"]["resolvedFrom"], string> = {
  wallet: "wallet entered",
  "pump.fun-curve": "pump.fun curve creator",
  "first-transaction": "mint's first transaction",
};

function Status({ state, lines = 4 }: { state: State; lines?: number }) {
  if (state.phase === "loading")
    return (
      <>
        <Skeleton lines={lines} />
        <LoadingNote>Reading the deployer&apos;s history… this can take up to a minute.</LoadingNote>
      </>
    );
  // 4xx: the API answered that it cannot report on this token (e.g. deployer unknown). That is a reason, not a failure.
  if (state.phase === "error" && state.error.status >= 400 && state.error.status < 500)
    return <Unavailable title="Dev DNA not available" reason={state.error.message} />;
  if (state.phase === "error") return <ErrorBox title="Dev DNA could not load" message={state.error.message} onRetry={state.retry} />;
  return null;
}

/** Overview card (half width). */
export function DevDnaCard({ state, onOpen }: { state: State; onOpen: () => void }) {
  const open = (
    <button type="button" onClick={onOpen} className="text-[0.75rem] text-faint hover:text-text">
      Full Dev DNA →
    </button>
  );
  return (
    <Card span={6} title="Dev DNA" action={state.phase === "ok" ? open : undefined} busy={state.phase === "loading"}>
      {state.phase !== "ok" ? <Status state={state} /> : <DevDnaSummary r={state.data} />}
    </Card>
  );
}

function DevDnaSummary({ r }: { r: DevDnaReport }) {
  const dep = r.sections.deployments;
  const fund = r.sections.funding;
  const others = dep.status === "ok" ? dep.data.deployments.filter((d) => d.mint !== r.subject.inputMint) : [];
  const top = fund.status === "ok" ? fund.data.topSources[0] : undefined;
  return (
    <>
      <KV
        rows={[
          { k: "Deployer", v: <AddressChip address={r.wallet.address} label="deployer" /> },
          {
            k: "Other tokens created",
            v: dep.status === "ok" ? `${others.length}${r.coverage.complete ? "" : "+"}` : "unavailable",
            tone: dep.status === "ok" ? "plain" : "faint",
          },
          {
            k: "Largest funding source",
            v:
              fund.status !== "ok" ? (
                "unavailable"
              ) : top ? (
                <span>
                  {top.label ? `${top.label.name} (${top.label.kind})` : short(top.address)} · {num(top.totalSol, 2)} SOL
                </span>
              ) : (
                "none found"
              ),
            tone: fund.status === "ok" && top ? "plain" : "faint",
          },
          { k: "SOL balance", v: r.wallet.solBalance !== null ? `${num(r.wallet.solBalance, 3)} SOL` : "unknown" },
        ]}
      />
      {r.findings.length > 0 && (
        <ul className="mt-2">
          {r.findings.slice(0, 2).map((f) => (
            <FindingRow key={f.id} severity={f.severity} title={f.title} detail={f.detail} evidence={f.evidence} />
          ))}
        </ul>
      )}
      <Note>{r.coverage.note}</Note>
    </>
  );
}

/** Full Dev DNA tab. */
export function DevDnaFull({ state }: { state: State }) {
  if (state.phase !== "ok")
    return (
      <Card title="Dev DNA" busy={state.phase === "loading"}>
        <Status state={state} lines={8} />
      </Card>
    );
  const r = state.data;
  const { deployments, funding, activity } = r.sections;

  return (
    <>
      <Card span={6} title="Deployer wallet">
        <KV
          rows={[
            { k: "Wallet", v: <AddressChip address={r.wallet.address} label="deployer wallet" /> },
            { k: "Identified from", v: RESOLVED[r.subject.resolvedFrom] },
            { k: "SOL balance", v: r.wallet.solBalance !== null ? `${num(r.wallet.solBalance, 3)} SOL` : "unknown" },
            { k: "Transactions scanned", v: `${num(r.coverage.transactionsScanned)}${r.coverage.complete ? " (all)" : ""}` },
            { k: "Report generated", v: ago(r.generatedAt) + (r.usage.cached ? " · cached" : "") },
          ]}
        />
        {r.subject.resolutionEvidence && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            <EvidenceLink ev={r.subject.resolutionEvidence} />
          </div>
        )}
        <Note>{r.coverage.note}</Note>
      </Card>

      <Card span={6} title="Dev DNA findings">
        {r.findings.length ? (
          <ul>
            {r.findings.map((f) => (
              <FindingRow key={f.id} severity={f.severity} title={f.title} detail={f.detail} evidence={f.evidence} />
            ))}
          </ul>
        ) : (
          <Unavailable title="No findings" reason="The scanned history produced no Dev DNA findings." />
        )}
      </Card>

      <Card title="Tokens created by this wallet">
        {deployments.status !== "ok" ? (
          <Unavailable reason={deployments.reason} />
        ) : deployments.data.deployments.length === 0 ? (
          <Unavailable title="None found" reason="No token creation was found in the scanned transactions." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-[0.8125rem]">
              <thead className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-faint">
                <tr>
                  <th className="py-2 font-normal">Token</th>
                  <th className="py-2 font-normal">Launchpad</th>
                  <th className="py-2 font-normal">Role</th>
                  <th className="py-2 text-right font-normal">Created</th>
                  <th className="py-2 text-right font-normal">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {deployments.data.deployments.map((d) => (
                  <tr key={d.signature} className="border-t border-border">
                    <td className="py-2">
                      <span className="mr-2">{d.symbol ? `$${d.symbol}` : d.name ?? "unnamed"}</span>
                      <AddressChip address={d.mint} href={`/app/investigate/${d.mint}`} label="token mint" />
                      {d.mint === r.subject.inputMint && <span className="ml-2 font-mono text-[0.625rem] text-accent">THIS TOKEN</span>}
                    </td>
                    <td className="py-2 text-muted">{d.launchpad}</td>
                    <td className="py-2 text-muted">{d.role === "fee-payer" ? "paid & signed" : "signed only"}</td>
                    <td className="py-2 text-right font-mono text-muted">{utc(d.createdAt)}</td>
                    <td className="py-2 text-right">
                      <EvidenceLink compact ev={{ label: "tx", url: solscan.tx(d.signature) }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {deployments.status === "ok" && deployments.data.lpMintsSkipped > 0 && (
          <Note>{deployments.data.lpMintsSkipped} liquidity-pool token mints were skipped (they are not launches).</Note>
        )}
      </Card>

      <Card span={6} title="Funding sources">
        {funding.status !== "ok" ? (
          <Unavailable reason={funding.reason} />
        ) : (
          <>
            {funding.data.first ? (
              <KV
                rows={[
                  {
                    k: funding.data.first.isFirstEver ? "First SOL received from" : "Earliest SOL seen from",
                    v: <AddressChip address={funding.data.first.from} label="funder" />,
                  },
                  { k: "Amount", v: `${num(funding.data.first.sol, 3)} SOL` },
                  { k: "When", v: utc(funding.data.first.at) },
                  { k: "Label", v: funding.data.first.label ? `${funding.data.first.label.name} (${funding.data.first.label.kind})` : "unlabelled", tone: funding.data.first.label ? "plain" : "faint" },
                ]}
              />
            ) : (
              <Unavailable title="No incoming SOL" reason="No incoming SOL transfer was found in the scanned transactions." />
            )}
            {funding.data.first && (
              <div className="mt-2">
                <EvidenceLink compact ev={{ label: "funding tx", url: solscan.tx(funding.data.first.signature) }} />
              </div>
            )}
            {funding.data.topSources.length > 0 && (
              <>
                <p className="mb-1 mt-4 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-faint">Largest sources</p>
                <ul>
                  {funding.data.topSources.map((s) => (
                    <li key={s.address} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2 text-[0.8125rem]">
                      <span className="flex flex-wrap items-center gap-2">
                        <AddressChip address={s.address} label="funding source" />
                        {s.label && <span className="text-muted">{s.label.name}</span>}
                      </span>
                      <span className="flex items-center gap-2 font-mono">
                        {num(s.totalSol, 2)} SOL · {s.transfers}×
                        <EvidenceLink compact ev={{ label: "tx", url: solscan.tx(s.firstSignature) }} />
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </Card>

      <Card span={6} title="Launch activity">
        {activity.status !== "ok" ? (
          <Unavailable reason={activity.reason} />
        ) : (
          <>
            <KV
              rows={[
                { k: "Tokens created", v: activity.data.total },
                { k: "Last 24 h / 7 d / 30 d", v: `${activity.data.last24h} / ${activity.data.last7d} / ${activity.data.last30d}` },
                { k: "First / last", v: `${utc(activity.data.firstAt).slice(0, 10)} → ${utc(activity.data.lastAt).slice(0, 10)}` },
                { k: "Median gap", v: activity.data.medianGapHours !== null ? duration(activity.data.medianGapHours) : "—" },
                {
                  k: "By launchpad",
                  v:
                    Object.entries(activity.data.byLaunchpad)
                      .map(([k, n]) => `${k} ${n}`)
                      .join(" · ") || "—",
                },
              ]}
            />
            {activity.data.byMonth.length > 0 && <MonthBars months={activity.data.byMonth} />}
          </>
        )}
      </Card>

      <Card title="Dev DNA limitations">
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[0.8125rem] text-muted marker:text-faint">
          {r.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="mt-4 border-t border-dashed border-border pt-3 text-[0.78rem] text-faint">{r.disclaimer}</p>
      </Card>
    </>
  );
}

function MonthBars({ months }: { months: { month: string; count: number }[] }) {
  const max = Math.max(...months.map((m) => m.count), 1);
  const shown = months.slice(-12);
  return (
    <div className="mt-4">
      <p className="mb-2 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-faint">Tokens per month (UTC)</p>
      <ul className="flex flex-col gap-1">
        {shown.map((m) => (
          <li key={m.month} className="grid grid-cols-[64px_minmax(0,1fr)_36px] items-center gap-2 text-[0.75rem]">
            <span className="font-mono text-faint">{m.month}</span>
            <span className="h-2 rounded bg-surface-2">
              <i className="block h-full rounded bg-muted" style={{ width: `${(m.count / max) * 100}%` }} />
            </span>
            <span className="text-right font-mono">{m.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
