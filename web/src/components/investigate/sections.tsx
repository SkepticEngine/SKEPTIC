"use client";

import { formatReserve, liquidityIsPartial, POOL_CAP_NOTE, solanaValueBelowMarketCap, tradesArePartial } from "@/lib/investigate/liquidity";
import { top10Concentration } from "@/lib/investigate/concentration";
import { mispricedNote } from "@/lib/investigate/pool-price";
import type {
  ActivityData,
  DeployerData,
  Finding,
  HoldersData,
  InvestigationReport,
  LiquidityData,
  MetadataData,
  MintData,
  Section,
  TradeWindow,
} from "@/lib/investigate/types";
import { ago, duration, num, pct, safeHref, short, solscan, usd, utc } from "./format";
import { RiskBadge } from "./RiskBadge";
import { AddressChip, Card, CONCENTRATION_COLOR, EvidenceLink, FindingRow, KV, Note, Unavailable, type Tone } from "./ui";

/* Report cards built from GET /api/investigate/[mint]. Each one renders its section's
   data or the reason the API gave for not having it. */

const PROGRAM: Record<MintData["program"], string> = { "spl-token": "SPL Token", "token-2022": "Token-2022" };

/* ---------------- Token header ---------------- */

export function tokenAgeHours(r: InvestigationReport): { hours: number; basis: string } | null {
  const d = r.sections.deployer;
  if (d.status === "ok" && d.data.ageHours !== null) return { hours: d.data.ageHours, basis: "from creation" };
  const l = r.sections.liquidity;
  if (l.status === "ok" && l.data.earliestPairAt) {
    return { hours: (Date.parse(r.generatedAt) - Date.parse(l.data.earliestPairAt)) / 3_600_000, basis: "from first pool" };
  }
  return null;
}

function poolLabel(l: Section<LiquidityData>): string {
  if (l.status !== "ok") return "unavailable";
  const p = l.data.pairs[0];
  if (p) return `${p.dex} · ${p.quoteSymbol}`;
  if (l.data.bondingCurve) return l.data.bondingCurve.complete ? "pump.fun (curve complete)" : "pump.fun curve";
  return "none found";
}

export function TokenHeader({ report }: { report: InvestigationReport }) {
  const { token, classification } = report;
  const age = tokenAgeHours(report);
  const symbol = token.symbol ? `$${token.symbol}` : null;
  const initials = (token.symbol || token.name || "?").replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2).toUpperCase() || "?";

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-[22px] gap-y-4 rounded-[14px] border border-border bg-surface p-[22px] min-[820px]:grid-cols-[auto_minmax(0,1fr)_auto]">
      <div
        aria-hidden
        className="flex size-[60px] items-center justify-center rounded-[14px] border border-border-strong bg-[linear-gradient(135deg,#2a2a30,#1a1a1e)] font-display text-[1.375rem] font-bold text-muted"
      >
        {initials}
      </div>
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-baseline gap-x-2.5 font-display text-[1.625rem] leading-tight tracking-[-0.01em]">
          <span className="break-all">{symbol ?? token.name ?? "Unnamed token"}</span>
          {symbol && token.name && <span className="text-[0.9375rem] font-medium text-faint">{token.name}</span>}
        </h1>
        <div className="mt-1.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[0.78rem] text-faint">
          <span className="inline-flex items-center gap-1.5">
            CA <AddressChip address={report.mint} href={solscan.token(report.mint)} label="contract address" />
          </span>
          <span>
            Age <span className="font-mono text-muted">{age ? duration(age.hours) : "unknown"}</span>
            {age && <span className="text-faint"> ({age.basis})</span>}
          </span>
          <span>
            Pool <span className="font-mono text-muted">{poolLabel(report.sections.liquidity)}</span>
          </span>
          <span title={utc(report.generatedAt)}>
            Report generated <span className="font-mono text-muted">{ago(report.generatedAt)}</span>
          </span>
        </div>
      </div>
      <div className="col-span-2 min-[820px]:col-span-1 min-[820px]:text-right">
        <RiskBadge level={classification.level} complete={classification.complete} />
        <p className="mt-2 max-w-[340px] font-sans text-[0.75rem] text-faint min-[820px]:ml-auto">
          {classification.note}{" "}
          <a href="#evidence" className="underline underline-offset-2 hover:text-text">
            {report.findings.length} findings
          </a>
        </p>
      </div>
    </div>
  );
}

/* ---------------- Findings ---------------- */

export function FindingsCard({
  findings,
  drivers,
  limit,
  onShowAll,
  span = 7,
}: {
  findings: Finding[];
  drivers: string[];
  limit?: number;
  onShowAll?: () => void;
  span?: 7 | 12;
}) {
  const shown = limit ? findings.slice(0, limit) : findings;
  return (
    <Card
      span={span}
      id={limit ? undefined : "evidence"}
      title={limit ? "Key findings" : "All findings & evidence"}
      action={
        limit && findings.length > limit && onShowAll ? (
          <button type="button" onClick={onShowAll} className="text-[0.75rem] text-faint hover:text-text">
            All {findings.length} findings →
          </button>
        ) : undefined
      }
    >
      {findings.length === 0 ? (
        <Unavailable title="No findings" reason="The checks that ran produced no findings for this token." />
      ) : (
        <ul>
          {shown.map((f) => (
            <FindingRow
              key={f.id}
              severity={f.severity}
              title={f.title}
              driver={drivers.includes(f.id)}
              detail={f.detail}
              evidence={f.evidence}
            />
          ))}
        </ul>
      )}
      {drivers.length > 0 && (
        <Note>
          {drivers.length} finding{drivers.length > 1 ? "s" : ""} set the risk level. Findings are sorted by severity.
        </Note>
      )}
    </Card>
  );
}

/* ---------------- AI summary ---------------- */

export function SummaryCard({ report }: { report: Pick<InvestigationReport, "summary"> }) {
  const s = report.summary;
  return (
    <Card span={5} title="Summary">
      {s.status === "ok" ? (
        <>
          <span className="mb-2.5 inline-flex items-center gap-1.5 rounded border border-[rgba(96,165,250,.35)] px-2 py-0.5 font-mono text-[0.6875rem] text-[var(--v-inconclusive)]">
            ◆ AI-assisted · written from the {s.data.basedOn.length} findings
          </span>
          <p className="text-[0.9rem] leading-relaxed text-muted">{s.data.text}</p>
          <p className="mt-2 font-mono text-[0.625rem] text-faint">model: {s.data.model}</p>
        </>
      ) : (
        <Unavailable title="AI summary unavailable" reason={s.reason} />
      )}
      <p className="mt-3 border-t border-dashed border-border pt-3 font-sans text-[0.75rem] text-faint">
        A detected risk level is not a recommendation to buy or sell. A low detected risk does not mean a token is safe.
      </p>
    </Card>
  );
}

/* ---------------- Contract & permissions ---------------- */

function authority(a: string | null, none: string): { v: React.ReactNode; tone: Tone } {
  return a ? { v: <AddressChip address={a} label="authority" />, tone: "warn" } : { v: none, tone: "ok" };
}

export function ContractCard({
  mint,
  contract,
  metadata,
  span = 4,
}: {
  mint: string;
  contract: Section<MintData>;
  metadata: Section<MetadataData>;
  span?: 4 | 6 | 12;
}) {
  if (contract.status !== "ok")
    return (
      <Card span={span} title="Contract & permissions">
        <Unavailable reason={contract.reason} />
      </Card>
    );
  const c = contract.data;
  const x = c.extensions;
  const mintAuth = authority(c.mintAuthority, "Revoked");
  const freeze = authority(c.freezeAuthority, "None");
  const meta =
    metadata.status !== "ok"
      ? { v: "unavailable", tone: "faint" as Tone }
      : metadata.data.isMutable === null
        ? { v: "not reported", tone: "faint" as Tone }
        : metadata.data.isMutable
          ? { v: "Mutable", tone: "warn" as Tone }
          : { v: "Immutable", tone: "ok" as Tone };

  const rows: { k: React.ReactNode; v: React.ReactNode; tone?: Tone }[] = [
    { k: "Mint authority", ...mintAuth },
    { k: "Freeze authority", ...freeze },
    { k: "Metadata update", ...meta },
    { k: "Token program", v: PROGRAM[c.program] },
    { k: "Decimals", v: c.decimals },
    { k: "Supply", v: num(c.supply) },
  ];
  if (metadata.status === "ok" && metadata.data.updateAuthority && metadata.data.isMutable)
    rows.splice(3, 0, { k: "Update authority", v: <AddressChip address={metadata.data.updateAuthority} label="update authority" /> });
  if (c.program === "token-2022") {
    if (x.permanentDelegate) rows.push({ k: "Permanent delegate", v: <AddressChip address={x.permanentDelegate} label="delegate" />, tone: "bad" });
    if (x.transferFeeBps !== null) rows.push({ k: "Transfer fee", v: pct(x.transferFeeBps / 100), tone: x.transferFeeBps > 0 ? "warn" : "plain" });
    if (x.transferHookProgram) rows.push({ k: "Transfer hook", v: <AddressChip address={x.transferHookProgram} label="hook program" />, tone: "warn" });
    if (x.defaultFrozen) rows.push({ k: "New accounts", v: "Frozen by default", tone: "warn" });
    if (x.nonTransferable) rows.push({ k: "Transfers", v: "Non-transferable", tone: "warn" });
    if (x.pausableAuthority) rows.push({ k: "Pausable", v: x.paused ? "Paused" : "Can be paused", tone: x.paused ? "bad" : "warn" });
    if (x.mintCloseAuthority) rows.push({ k: "Mint close authority", v: <AddressChip address={x.mintCloseAuthority} label="close authority" />, tone: "warn" });
  }

  return (
    <Card
      span={span}
      title="Contract & permissions"
      action={<EvidenceLink compact ev={{ label: "mint account", url: solscan.account(mint) }} />}
    >
      <KV rows={rows} />
      {c.program === "token-2022" && (
        <Note>Token-2022 extensions: {x.names.length ? x.names.join(", ") : "none"}.</Note>
      )}
      {metadata.status === "ok" && metadata.data.source === "dexscreener" && (
        <Note>No on-chain metadata was found; the name comes from DexScreener.</Note>
      )}
    </Card>
  );
}

/* ---------------- Liquidity ---------------- */

export function LiquidityCard({ liquidity, supply, span = 4 }: { liquidity: Section<LiquidityData>; supply: number; span?: 4 | 6 | 12 }) {
  if (liquidity.status !== "ok")
    return (
      <Card span={span} title="Liquidity">
        <Unavailable reason={liquidity.reason} />
      </Card>
    );
  const l = liquidity.data;
  const main = l.pairs[0];
  const mc = l.marketCapUsd ?? l.fdvUsd;
  // Reports saved before quote-aware curves carry only `realSol` (always SOL then).
  const curve = l.bondingCurve
    ? { ...l.bondingCurve, quoteSymbol: l.bondingCurve.quoteSymbol ?? "SOL", quoteAmount: l.bondingCurve.quoteAmount ?? l.bondingCurve.realSol }
    : null;

  // A full pool list means there may be more: liquidity summed over it is a minimum.
  const partial = liquidityIsPartial(l);
  const atLeast = partial ? "≥ " : "";

  const rows: { k: React.ReactNode; v: React.ReactNode; tone?: Tone }[] = [];
  if (main)
    rows.push({
      k: "Main pool",
      v: (
        <a href={safeHref(main.url)} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
          {main.dex} · {main.quoteSymbol} ↗
        </a>
      ),
    });
  rows.push(
    { k: "DEX liquidity", v: l.pricedPairCount ? `${atLeast}${usd(l.totalLiquidityUsd)}` : "not reported", tone: l.pricedPairCount ? "plain" : "faint" },
    { k: "Pools found", v: `${l.pairCount}${partial ? "+" : ""}${l.pricedPairCount !== l.pairCount ? ` (${l.pricedPairCount} ${l.mispricedPairCount ? "counted" : "priced"})` : ""}` },
  );
  // A market cap above everything minted on Solana: show the Solana figure beside it, and
  // no liquidity ratio, which would compare Solana pools with supply held elsewhere.
  const solanaValue = solanaValueBelowMarketCap(l, supply);
  if (mc && l.pricedPairCount && solanaValue === null) {
    const ratio = (l.totalLiquidityUsd / mc) * 100;
    // small ratios keep more digits, so they never read as "0%"
    rows.push({ k: `Liquidity / ${l.marketCapUsd ? "MC" : "FDV"}`, v: `${atLeast}${pct(ratio, ratio < 1 ? 3 : 1)}` });
  }
  if (l.marketCapUsd !== null) rows.push({ k: "Market cap (DexScreener)", v: usd(l.marketCapUsd) });
  else if (l.fdvUsd !== null) rows.push({ k: "FDV (DexScreener)", v: usd(l.fdvUsd) });
  if (solanaValue !== null) rows.push({ k: "Supply on Solana × price", v: usd(solanaValue) });
  if (l.volume24hUsd !== null) rows.push({ k: "24h volume", v: `${atLeast}${usd(l.volume24hUsd)}` });
  if (l.priceUsd !== null) rows.push({ k: "Price", v: usd(l.priceUsd) });
  if (curve)
    rows.push(
      {
        k: "pump.fun curve",
        v: curve.complete ? "Complete (graduated)" : "Active",
        tone: curve.complete ? "plain" : "warn",
      },
      { k: `${curve.quoteSymbol} in curve`, v: curve.quoteAmount !== null ? `${formatReserve(curve.quoteAmount)} ${curve.quoteSymbol}` : "not readable" },
    );
  rows.push({ k: "LP lock / burn", v: "not checked", tone: "faint" });

  return (
    <Card span={span} title="Liquidity" action={curve ? <EvidenceLink compact ev={{ label: "Curve", url: solscan.account(curve.address) }} /> : undefined}>
      {l.pairCount === 0 && !curve ? (
        <Unavailable title="No pools found" reason="DexScreener lists no pool for this token and no pump.fun bonding curve exists." />
      ) : (
        <KV rows={rows} />
      )}
      {solanaValue !== null && <Note>The market cap is larger than everything minted on Solana is worth, so it counts supply outside Solana too.</Note>}
      {!!l.mispricedPairCount && <Note>{mispricedNote(l.mispricedPairCount)}</Note>}
      {partial && <Note>{POOL_CAP_NOTE}</Note>}
      {l.earliestPairAt && <Note>First pool created {utc(l.earliestPairAt)}.</Note>}
    </Card>
  );
}

export function PoolsTable({ liquidity }: { liquidity: Section<LiquidityData> }) {
  if (liquidity.status !== "ok")
    return (
      <Card title="Pools">
        <Unavailable reason={liquidity.reason} />
      </Card>
    );
  const l = liquidity.data;
  return (
    <Card title="Pools" action={<span className="font-mono text-[0.6875rem] text-faint">{l.pairCount}{liquidityIsPartial(l) ? "+" : ""} found · 5 largest shown</span>}>
      {l.pairs.length === 0 ? (
        <Unavailable title="No DEX pools" reason="DexScreener lists no pool for this token." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[0.8125rem]">
            <thead className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-faint">
              <tr>
                <th className="py-2 font-normal">DEX</th>
                <th className="py-2 font-normal">Pair</th>
                <th className="py-2 text-right font-normal">Liquidity</th>
                <th className="py-2 text-right font-normal">Created</th>
                <th className="py-2 text-right font-normal">Evidence</th>
              </tr>
            </thead>
            <tbody>
              {l.pairs.map((p) => (
                <tr key={p.pairAddress} className="border-t border-border">
                  <td className="py-2">{p.dex}</td>
                  <td className="py-2 font-mono text-muted">
                    {short(p.pairAddress)} · {p.quoteSymbol}
                  </td>
                  <td className="py-2 text-right font-mono">{usd(p.liquidityUsd)}</td>
                  <td className="py-2 text-right font-mono text-muted">{p.createdAt ? utc(p.createdAt).slice(0, 10) : "—"}</td>
                  <td className="py-2 text-right">
                    <EvidenceLink compact ev={{ label: "pair", url: p.url }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* ---------------- Holder concentration ---------------- */

const round2 = (n: number) => Math.round(n * 100) / 100;

export function Bar({ label, value, hint, refs = [] }: { label: string; value: number; hint?: string; refs?: number[] }) {
  // the engine's own scale for the top-10 wallet finding
  const color = CONCENTRATION_COLOR[top10Concentration(value)];
  return (
    <div>
      <div className="mb-1.5 flex justify-between gap-3 text-[0.8125rem]">
        <span>
          {label}
          {hint && <span className="text-faint"> · {hint}</span>}
        </span>
        <b className="font-mono font-medium">{pct(value)}</b>
      </div>
      <div
        className="relative h-[9px] rounded-[5px] bg-surface-2"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
      >
        <i className="block h-full rounded-[5px]" style={{ width: `${Math.min(100, value)}%`, background: color }} />
        {refs.map((r) => (
          <span key={r} title={`${r}% reference line`} className="absolute -bottom-[3px] -top-[3px] w-px bg-muted" style={{ left: `${r}%` }} />
        ))}
      </div>
    </div>
  );
}

export function HoldersCard({
  holders,
  span = 4,
  total,
}: {
  holders: Section<HoldersData>;
  span?: 4 | 12;
  /** Total holder count, when the report has one. */
  total?: InvestigationReport["holderCount"];
}) {
  if (holders.status !== "ok")
    return (
      <Card span={span} title="Holder concentration">
        <Unavailable reason={holders.reason} />
      </Card>
    );
  const h = holders.data;
  const wallets = h.holders.filter((x) => !x.programControlled);
  const top20Wallets = round2(wallets.slice(0, 20).reduce((s, x) => s + x.pctOfSupply, 0));
  const programPct = round2(h.holders.filter((x) => x.programControlled).reduce((s, x) => s + x.pctOfSupply, 0));

  return (
    <Card span={span} title="Holder concentration">
      {h.holders.length === 0 ? (
        <Unavailable title="No holders" reason="The RPC returned no token accounts with a balance." />
      ) : (
        <>
          {total?.status === "ok" && (
            <p className="mb-3.5 flex items-baseline justify-between gap-3 border-b border-border pb-3">
              <span className="text-[0.8125rem] text-muted">Total holders</span>
              <span className="font-mono text-lg" title={`Counted ${utc(total.data.countedAt)} from the token accounts on-chain`}>
                {total.data.lowerBound ? `at least ${num(total.data.count)}` : num(total.data.count)}
              </span>
            </p>
          )}
          <div className="flex flex-col gap-3.5">
            <Bar label="Top 10 wallets" value={h.top10WalletsPct} refs={[30, 50]} />
            <Bar label={`Top ${Math.min(20, wallets.length)} wallets`} value={top20Wallets} hint={`all personal wallets in the sample`} />
            <Bar label="Top 10 accounts" value={h.top10Pct} hint="incl. pools & curves" />
          </div>
          <Note>
            Cumulative share of supply, measured on the {h.sampled} largest token accounts.
            {programPct > 0 ? ` Program-controlled accounts (pools, vaults, curves) hold ${pct(programPct)} and are excluded from "wallets".` : ""}{" "}
            Reference lines at 30% and 50%.
          </Note>
        </>
      )}
    </Card>
  );
}

export function HolderTable({ holders, mint }: { holders: Section<HoldersData>; mint: string }) {
  if (holders.status !== "ok")
    return (
      <Card title="Largest token accounts">
        <Unavailable reason={holders.reason} />
      </Card>
    );
  const h = holders.data;
  return (
    <Card
      title="Largest token accounts"
      action={<EvidenceLink compact ev={{ label: "Holder list", url: `${solscan.token(mint)}#holders` }} />}
    >
      {h.holders.length === 0 ? (
        <Unavailable title="No holders" reason="The RPC returned no token accounts with a balance." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[0.8125rem]">
            <thead className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-faint">
              <tr>
                <th className="py-2 font-normal">#</th>
                <th className="py-2 font-normal">Owner</th>
                <th className="py-2 font-normal">Type</th>
                <th className="py-2 text-right font-normal">Amount</th>
                <th className="py-2 text-right font-normal">Supply</th>
              </tr>
            </thead>
            <tbody>
              {h.holders.map((x, i) => (
                <tr key={x.tokenAccount} className="border-t border-border">
                  <td className="py-2 font-mono text-faint">{i + 1}</td>
                  <td className="py-2">
                    {x.owner ? <AddressChip address={x.owner} label="owner" /> : <AddressChip address={x.tokenAccount} label="token account" />}
                  </td>
                  <td className="py-2 text-muted">{x.label ?? (x.programControlled ? "Program account" : "Wallet")}</td>
                  <td className="py-2 text-right font-mono">{num(x.amount)}</td>
                  <td className="py-2 text-right font-mono">{pct(x.pctOfSupply)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Note>A standard RPC returns at most the 20 largest token accounts; the total holder count is not available in this version.</Note>
    </Card>
  );
}

/* ---------------- Deployer ---------------- */

export function DeployerCard({ deployer, span = 6 }: { deployer: Section<DeployerData>; span?: 6 | 12 }) {
  if (deployer.status !== "ok")
    return (
      <Card span={span} title="Deployer">
        <Unavailable reason={deployer.reason} />
      </Card>
    );
  const d = deployer.data;
  const rows: { k: React.ReactNode; v: React.ReactNode; tone?: Tone }[] = [
    { k: "Deployer wallet", v: <AddressChip address={d.address} label="deployer" /> },
    { k: "Read from", v: d.source === "pump.fun-curve" ? "pump.fun curve creator" : "first transaction" },
    { k: "Created", v: utc(d.createdAt) },
    { k: "Age", v: d.ageHours !== null ? duration(d.ageHours) : "unknown" },
    { k: "SOL balance", v: d.solBalance !== null ? `${num(d.solBalance, 3)} SOL` : "unknown", tone: d.solBalance === null ? "faint" : "plain" },
  ];
  if (d.source === "first-transaction")
    rows.push({
      k: "Mint creation in first tx",
      v: d.confirmedMintCreation ? "Confirmed" : "Not confirmed",
      tone: d.confirmedMintCreation ? "plain" : "warn",
    });
  // The mint's own keypair signs its creation; it is not a wallet.
  const otherSigners = d.signers.slice(1).filter((s) => s !== d.mint);
  if (otherSigners.length) rows.push({ k: "Other signers", v: otherSigners.map((s) => short(s)).join(", ") });

  return (
    <Card
      span={span}
      title="Deployer"
      action={
        <div className="flex flex-wrap gap-1.5">
          {d.creationSignature && <EvidenceLink compact ev={{ label: "creation tx", url: solscan.tx(d.creationSignature) }} />}
          {d.curveAddress && <EvidenceLink compact ev={{ label: "curve", url: solscan.account(d.curveAddress) }} />}
        </div>
      }
    >
      <KV rows={rows} />
    </Card>
  );
}

/* ---------------- Activity indicators ---------------- */

function TradeRow({ label, w, atLeast }: { label: string; w: TradeWindow; atLeast: string }) {
  const total = w.buys + w.sells;
  return (
    <tr className="whitespace-nowrap border-t border-border">
      <td className="py-2 text-muted">{label}</td>
      <td className="py-2 pl-3 text-right font-mono">{atLeast}{num(w.buys)}</td>
      <td className="py-2 pl-3 text-right font-mono">{atLeast}{num(w.sells)}</td>
      <td className="py-2 pl-3 text-right font-mono text-muted">{total ? pct((w.buys / total) * 100, 0) : "—"}</td>
      <td className="py-2 pl-3 text-right font-mono">{atLeast}{usd(w.volumeUsd)}</td>
    </tr>
  );
}

export function ActivityCard({ activity, span = 6 }: { activity: Section<ActivityData>; span?: 6 | 12 }) {
  if (activity.status !== "ok")
    return (
      <Card span={span} title="Activity indicators">
        <Unavailable reason={activity.reason} />
      </Card>
    );
  const { trades, onChain, notes } = activity.data;
  const partial = trades ? tradesArePartial(trades) : false;
  const atLeast = partial ? "≥ " : "";
  return (
    <Card
      span={span}
      title="Activity indicators"
      action={trades ? <EvidenceLink compact ev={{ label: `busiest: ${trades.busiestPair.dex}`, url: trades.busiestPair.url }} /> : undefined}
    >
      {trades ? (
        <>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[360px] text-left text-[0.8125rem]">
            <thead className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-faint">
              <tr>
                <th className="py-1.5 font-normal">DEX trades</th>
                <th className="py-1.5 text-right font-normal">Buys</th>
                <th className="py-1.5 text-right font-normal">Sells</th>
                <th className="py-1.5 text-right font-normal">Buy share</th>
                <th className="py-1.5 text-right font-normal">Volume</th>
              </tr>
            </thead>
            <tbody>
              <TradeRow label="1 h" w={trades.windows.h1} atLeast={atLeast} />
              <TradeRow label="6 h" w={trades.windows.h6} atLeast={atLeast} />
              <TradeRow label="24 h" w={trades.windows.h24} atLeast={atLeast} />
            </tbody>
          </table>
        </div>
        <Note>
          Summed across {trades.pairsCounted} pool{trades.pairsCounted === 1 ? "" : "s"}, as reported by DexScreener.
          {partial ? ` ${POOL_CAP_NOTE}` : ""}
        </Note>
        </>
      ) : null}
      {onChain && (
        <div className={trades ? "mt-4" : ""}>
          <p className="mb-1 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-faint">On-chain (mint account)</p>
          <KV
            rows={[
              { k: "Latest transaction", v: onChain.latestSignature ? <a className="hover:underline" href={solscan.tx(onChain.latestSignature)} target="_blank" rel="noopener noreferrer">{ago(onChain.latestAt)} ↗</a> : "none" },
              { k: "Last hour", v: `${onChain.inLastHour}${onChain.capped && onChain.inLastHour === onChain.sampled ? "+" : ""}` },
              { k: "Last 24 h", v: `${onChain.inLast24h}${onChain.capped && onChain.inLast24h === onChain.sampled ? "+" : ""}` },
              { k: "Failed in sample", v: `${onChain.failed} of ${onChain.sampled}` },
              {
                k: "Sample spans",
                v: onChain.sampleSpanHours !== null ? duration(onChain.sampleSpanHours) : "—",
              },
            ]}
          />
          {onChain.capped && <Note>The sample hit its limit of {onChain.sampled} transactions, so counts are lower bounds.</Note>}
        </div>
      )}
      {notes.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {notes.map((n) => (
            <li key={n} className="font-sans text-[0.75rem] text-faint">
              Not available — {n}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ---------------- Limitations & disclaimer ---------------- */

export function LimitationsCard({ report }: { report: Pick<InvestigationReport, "limitations" | "disclaimer"> }) {
  return (
    <Card title="Limitations">
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[0.8125rem] text-muted marker:text-faint">
        {report.limitations.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <p className="mt-4 border-t border-dashed border-border pt-3 text-[0.78rem] text-faint">{report.disclaimer}</p>
      {!/does not mean a token is safe/i.test(report.disclaimer) && (
        <p className="mt-1 text-[0.78rem] text-faint">A low detected risk does not mean a token is safe.</p>
      )}
    </Card>
  );
}
