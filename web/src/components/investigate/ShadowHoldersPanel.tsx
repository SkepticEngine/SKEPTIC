"use client";

import type { FunderKind, ShadowHoldersReport } from "@/lib/shadow-holders/types";
import { ago, num, pct, plural, short, solscan, utc } from "./format";
import type { ApiState } from "./useApi";
import { AddressChip, Card, EvidenceLink, ErrorBox, FindingRow, KV, LoadingNote, Note, PotentialTag, Skeleton, Unavailable } from "./ui";

/* Shadow Holders (basic), loaded from GET /api/shadow-holders/[mint] on its own.
   Every group, cluster and link is POTENTIAL: a pattern to check, not proof of common ownership. */

type State = ApiState<ShadowHoldersReport> & { retry: () => void };

const KIND: Record<FunderKind, string> = {
  wallet: "wallet",
  deployer: "the deployer",
  "top-holder": "another top holder",
  exchange: "exchange",
  "high-volume": "high-volume address",
};

const POTENTIAL_NOTE = "Shared funding or transfers are indicators, not proof of common ownership.";

function Status({ state, lines = 4 }: { state: State; lines?: number }) {
  if (state.phase === "loading")
    return (
      <>
        <Skeleton lines={lines} />
        <LoadingNote>Tracing how the top holders were funded… this can take up to a minute.</LoadingNote>
      </>
    );
  if (state.phase === "error" && state.error.status >= 400 && state.error.status < 500)
    return <Unavailable title="Shadow Holders not available" reason={state.error.message} />;
  if (state.phase === "error")
    return <ErrorBox title="Shadow Holders could not load" message={state.error.message} onRetry={state.retry} />;
  return null;
}

/** Overview card (half width). */
export function ShadowHoldersCard({ state, onOpen }: { state: State; onOpen: () => void }) {
  return (
    <Card
      span={6}
      title="Shadow Holders"
      busy={state.phase === "loading"}
      action={
        state.phase === "ok" ? (
          <button type="button" onClick={onOpen} className="text-[0.75rem] text-faint hover:text-text">
            All links →
          </button>
        ) : undefined
      }
    >
      {state.phase !== "ok" ? <Status state={state} /> : <Summary r={state.data} />}
    </Card>
  );
}

function Summary({ r }: { r: ShadowHoldersReport }) {
  const groupedPct = r.clusters.reduce((s, c) => s + c.pctOfSupply, 0);
  return (
    <>
      <ul className="text-[0.875rem]">
        <Row label="Wallets analysed" value={`${r.scope.walletsAnalysed} · ${pct(r.scope.analysedPct)} of supply`} />
        <Row label={<>Shared-funding groups<PotentialTag /></>} value={r.fundingGroups.length} />
        <Row label={<>Direct transfer links<PotentialTag /></>} value={r.transferLinks.length} />
        <Row
          label={<>Wallets in clusters<PotentialTag /></>}
          value={`${new Set(r.clusters.flatMap((c) => c.wallets)).size} · ${pct(groupedPct)}`}
        />
        {r.deployerFunded && (
          <Row label={<>Funded by the deployer<PotentialTag /></>} value={`${r.deployerFunded.wallets.length} · ${pct(r.deployerFunded.pctOfSupply)}`} />
        )}
      </ul>
      {r.findings.length > 0 && (
        <ul className="mt-2">
          {r.findings.slice(0, 2).map((f) => (
            <FindingRow key={f.id} severity={f.severity} title={f.title} detail={f.detail} evidence={f.evidence} />
          ))}
        </ul>
      )}
      <Note>{POTENTIAL_NOTE}</Note>
    </>
  );
}

function Row({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 border-b border-border py-[11px] last:border-none">
      <span className="text-muted">{label}</span>
      <b className="text-right font-mono font-medium">{value}</b>
    </li>
  );
}

/** Full Shadow Holders tab. */
export function ShadowHoldersFull({ state }: { state: State }) {
  if (state.phase !== "ok")
    return (
      <Card title="Shadow Holders" busy={state.phase === "loading"}>
        <Status state={state} lines={8} />
      </Card>
    );
  const r = state.data;
  const dep = r.deployer;

  return (
    <>
      <Card span={6} title="Scope">
        <KV
          rows={[
            { k: "Largest accounts read", v: r.scope.holderSample },
            { k: "Personal wallets analysed", v: `${r.scope.walletsAnalysed} of max ${r.scope.walletLimit}` },
            { k: "Their share of supply", v: pct(r.scope.analysedPct) },
            { k: "Signatures read per wallet", v: `up to ${num(r.scope.maxSignaturesPerWallet)}` },
            {
              k: "Deployer",
              v: dep.status === "ok" ? <AddressChip address={dep.data.address} label="deployer" /> : "unavailable",
              tone: dep.status === "ok" ? "plain" : "faint",
            },
            {
              k: "Deployer's holder rank",
              v: dep.status === "ok" ? (dep.data.holderRank ? `#${dep.data.holderRank}` : "not in top accounts") : "—",
            },
            { k: "Report generated", v: ago(r.generatedAt) + (r.cost.cached ? " · cached" : "") },
          ]}
        />
        {dep.status !== "ok" && <Note>Deployer: {dep.reason}</Note>}
        {r.scope.exchangeHolders.length > 0 && (
          <Note>
            Excluded exchange wallets:{" "}
            {r.scope.exchangeHolders.map((e) => `${e.exchange} (#${e.rank}, ${pct(e.pctOfSupply)})`).join(", ")}.
          </Note>
        )}
      </Card>

      <Card span={6} title="Shadow Holders findings">
        {r.findings.length ? (
          <ul>
            {r.findings.map((f) => (
              <FindingRow key={f.id} severity={f.severity} title={f.title} detail={f.detail} evidence={f.evidence} />
            ))}
          </ul>
        ) : (
          <Unavailable title="No findings" reason="No shared funding or direct transfers were found among the analysed wallets." />
        )}
      </Card>

      <Card title={<>Shared funding groups<PotentialTag /></>}>
        {r.fundingGroups.length === 0 && !r.deployerFunded ? (
          <Unavailable title="None found" reason="No two analysed wallets received their first SOL from the same ordinary wallet." />
        ) : (
          <ul>
            {r.deployerFunded && (
              <GroupRow
                title={<>Funded by the deployer<PotentialTag /></>}
                wallets={r.deployerFunded.wallets}
                pctOfSupply={r.deployerFunded.pctOfSupply}
                summary={`${r.deployerFunded.wallets.length} analysed wallet(s) received their first SOL from the deployer.`}
                evidence={r.deployerFunded.evidence}
              />
            )}
            {r.fundingGroups.map((g) => (
              <GroupRow
                key={g.id}
                title={
                  <>
                    Funded by {KIND[g.funderKind]} <AddressChip address={g.funder} label="funder" />
                    <PotentialTag />
                  </>
                }
                wallets={g.wallets}
                pctOfSupply={g.pctOfSupply}
                summary={g.summary}
                evidence={g.evidence}
              />
            ))}
          </ul>
        )}
        <Note>{POTENTIAL_NOTE}</Note>
      </Card>

      <Card span={6} title={<>Direct transfers<PotentialTag /></>}>
        {r.transferLinks.length === 0 ? (
          <Unavailable title="None found" reason="No direct SOL or token transfer, or shared transaction, was found between analysed wallets." />
        ) : (
          <ul>
            {r.transferLinks.map((t) => (
              <li key={t.id} className="border-b border-border py-2.5 last:border-none">
                <p className="flex flex-wrap items-center gap-1.5 text-[0.8125rem]">
                  <AddressChip address={t.from} label="sender" /> <span className="text-faint">→</span> <AddressChip address={t.to} label="receiver" />
                  <span className="font-mono text-[0.6875rem] text-faint">
                    {t.kind === "co-signed" ? "co-signed" : t.kind === "sol" ? "SOL" : t.thisToken ? "this token" : "other token"}
                    {t.amount !== null ? ` · ${num(t.amount, 3)}` : ""}
                  </span>
                  <PotentialTag />
                </p>
                <p className="mt-1 text-[0.75rem] text-faint">{t.summary} · {utc(t.at)}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {t.evidence.map((e) => (
                    <EvidenceLink key={e.url} compact ev={e} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card span={6} title={<>Clusters<PotentialTag /></>}>
        {r.clusters.length === 0 ? (
          <Unavailable title="None found" reason="No wallets are joined by a funding or transfer indicator." />
        ) : (
          <ul>
            {r.clusters.map((c) => (
              <li key={c.id} className="border-b border-border py-2.5 last:border-none">
                <p className="flex flex-wrap items-center justify-between gap-2 text-[0.8125rem]">
                  <span>
                    {plural(c.wallets.length, "wallet")}
                    {/* the deployer is listed only when it is a top holder; otherwise it is linked, not counted */}
                    {c.includesDeployer
                      ? r.deployer.status === "ok" && c.wallets.includes(r.deployer.data.address)
                        ? " incl. the deployer"
                        : " linked to the deployer"
                      : ""}
                    <PotentialTag />
                  </span>
                  <b className="font-mono font-medium">{pct(c.pctOfSupply)}</b>
                </p>
                <p className="mt-1 font-mono text-[0.6875rem] text-faint">{c.wallets.map((w) => short(w)).join(" · ")}</p>
                <p className="mt-1 text-[0.75rem] text-faint">Basis: {c.basis.join("; ")}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {r.commonSources.length > 0 && (
        <Card title="Common sources (not treated as related)">
          <ul>
            {r.commonSources.map((s) => (
              <li key={s.funder} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2 text-[0.8125rem] last:border-none">
                <span className="flex flex-wrap items-center gap-2">
                  {s.name ?? KIND[s.kind]} <AddressChip address={s.funder} label="source" />
                </span>
                <span className="flex items-center gap-2 font-mono">
                  {plural(s.wallets.length, "wallet")} · {pct(s.pctOfSupply)}
                  {s.evidence[0] && <EvidenceLink compact ev={s.evidence[0]} />}
                </span>
              </li>
            ))}
          </ul>
          <Note>Many unrelated people withdraw from the same exchange or busy service, so these are listed but not counted as relationships.</Note>
        </Card>
      )}

      <Card title="Analysed wallets">
        {r.wallets.length === 0 ? (
          <Unavailable title="None" reason="No personal wallets were found among the largest token accounts." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[0.8125rem]">
              <thead className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-faint">
                <tr>
                  <th className="py-2 font-normal">#</th>
                  <th className="py-2 font-normal">Wallet</th>
                  <th className="py-2 text-right font-normal">Supply</th>
                  <th className="py-2 font-normal pl-4">First funded by</th>
                  <th className="py-2 text-right font-normal">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {r.wallets.map((w) => (
                  <tr key={w.owner} className="border-t border-border align-top">
                    <td className="py-2 font-mono text-faint">{w.rank}</td>
                    <td className="py-2">
                      <AddressChip address={w.owner} label="wallet" />
                      {w.isDeployer && <span className="ml-2 font-mono text-[0.625rem] text-accent">DEPLOYER</span>}
                    </td>
                    <td className="py-2 text-right font-mono">{pct(w.pctOfSupply)}</td>
                    <td className="py-2 pl-4 text-muted">
                      {w.funding.status === "ok" ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          {w.funding.data.exchange ?? KIND[w.funding.data.kind]} <AddressChip address={w.funding.data.funder} label="funder" />
                          <span className="font-mono text-[0.6875rem] text-faint">{num(w.funding.data.sol, 3)} SOL</span>
                        </span>
                      ) : (
                        <span className="text-[0.75rem] text-faint">{w.funding.reason}</span>
                      )}
                    </td>
                    <td className="py-2 text-right">
                      {w.funding.status === "ok" ? (
                        <EvidenceLink compact ev={{ label: "tx", url: solscan.tx(w.funding.data.signature) }} />
                      ) : (
                        <span className="font-mono text-[0.6875rem] text-faint">{w.history.complete ? "—" : "history partial"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Shadow Holders limitations">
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

function GroupRow({
  title,
  wallets,
  pctOfSupply,
  summary,
  evidence,
}: {
  title: React.ReactNode;
  wallets: string[];
  pctOfSupply: number;
  summary: string;
  evidence: { label: string; url: string }[];
}) {
  return (
    <li className="border-b border-border py-2.5 last:border-none">
      <p className="flex flex-wrap items-center justify-between gap-2 text-[0.8125rem]">
        <span className="inline-flex flex-wrap items-center gap-1.5">{title}</span>
        <b className="font-mono font-medium">
          {plural(wallets.length, "wallet")} · {pct(pctOfSupply)}
        </b>
      </p>
      <p className="mt-1 text-[0.75rem] text-faint">{summary}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {evidence.map((e) => (
          <EvidenceLink key={e.url} compact ev={e} />
        ))}
      </div>
    </li>
  );
}
