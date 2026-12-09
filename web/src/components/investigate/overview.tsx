"use client";

import Image from "next/image";
import { useState } from "react";
import type { DevDnaReport } from "@/lib/dev-dna/types";
import type { PriceHistory } from "@/lib/investigate/chart";
import { BRIDGED_FINDING, ISSUER_FINDING } from "@/lib/investigate/issuers";
import { top10Concentration } from "@/lib/investigate/concentration";
import { liquidityHeadline, liquidityIsPartial, solanaValueBelowMarketCap } from "@/lib/investigate/liquidity";
import { BANDS, riskScore, type RiskScore } from "@/lib/investigate/score";
import { EVM_CHAINS, explorer } from "@/lib/chains";
import { isEvmReport, type AnyReport } from "@/lib/investigate/any";
import type { InvestigationReport, RiskLevel } from "@/lib/investigate/types";
import type { ShadowHoldersReport } from "@/lib/shadow-holders/types";
import { ago, num, pct, safeHref, solscan, usd, utc } from "./format";
import { RISK } from "./RiskBadge";
import { AddressChip, CONCENTRATION_COLOR, SeverityIcon, Skeleton } from "./ui";
import type { ApiState } from "./useApi";

/* The Overview tab of the Investigate report (template: header score card, risk
   breakdown, key findings, holders, price & activity, related intelligence, case files).
   Every number comes from the report or its panels; a missing source shows why. */

const PROGRAM = { "spl-token": "SPL", "token-2022": "Token-2022" } as const;

/** Overview card: rounded panel with an icon title. */
export function Panel({
  title,
  icon,
  action,
  className = "",
  children,
  busy,
}: {
  title: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
  busy?: boolean;
}) {
  return (
    <section aria-busy={busy || undefined} className={`fit-panel min-w-0 rounded-[14px] border border-border bg-surface px-3.5 pb-2.5 pt-3 ${className}`}>
      <div className="mb-2.5 flex shrink-0 items-center justify-between gap-2">
        <h3 className="flex items-center gap-2.5 font-display text-[0.98rem] font-semibold">
          {icon && <span className="text-accent">{icon}</span>}
          {title}
        </h3>
        {action}
      </div>
      <div className="fit-body">{children}</div>
    </section>
  );
}

function Icon({ d, size = 18 }: { d: React.ReactNode; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.9} aria-hidden>
      {d}
    </svg>
  );
}

export const ICON = {
  bars: <Icon d={<path d="M5 20v-6M10 20V9M15 20v-9M20 20V4" />} />,
  doc: <Icon d={<><path d="M7 3h7l4 4v14H7z" /><path d="M10 11h5M10 15h5" /></>} />,
  people: <Icon d={<><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.4" /><path d="M3.5 19c.6-3 2.8-5 5.5-5s4.9 2 5.5 5M15 14.2c2.6 0 4.6 1.7 5.2 4.8" /></>} />,
  trend: <Icon d={<path d="M3 17l6-6 4 4 8-8M15 7h6v6" />} />,
  graph: <Icon d={<><circle cx="6" cy="6" r="2.2" /><circle cx="18" cy="7" r="2.2" /><circle cx="12" cy="18" r="2.2" /><path d="M8 7l8 0M7 8l4 8M17 9l-4 7" /></>} />,
  folder: <Icon d={<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />} />,
  info: <Icon size={14} d={<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5v.5" /></>} />,
};

/* ---------------- Header: token + SKEPTIC Risk Score ---------------- */

function TokenLogo({ report }: { report: AnyReport }) {
  const [broken, setBroken] = useState(false);
  const { token } = report;
  const initials = (token.symbol || token.name || "?").replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2).toUpperCase() || "?";
  const src = safeHref(token.image ?? null);
  if (src && !broken)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote logo from DexScreener's CDN, any host
      <img
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="size-[60px] shrink-0 rounded-[14px] border border-border-strong object-cover"
      />
    );
  return (
    <div
      aria-hidden
      className="flex size-[60px] shrink-0 items-center justify-center rounded-[14px] border border-border-strong bg-[linear-gradient(135deg,#2a2a30,#1a1a1e)] font-display text-[1.5rem] font-bold text-muted"
    >
      {initials}
    </div>
  );
}

function Shield() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

/** The chain pill, token standard and explorer of a report (Solana unless it is an EVM report). */
function chainInfo(report: AnyReport) {
  if (isEvmReport(report)) {
    const c = EVM_CHAINS[report.chain];
    return { name: c.name, pill: c.name, colors: c.colors, standard: report.token.standard, explorerName: c.explorer.name, tokenUrl: explorer.token(c.id, report.mint) };
  }
  return {
    name: "Solana",
    pill: "SOL",
    colors: ["#14F195", "#9945FF"],
    standard: PROGRAM[report.token.program],
    explorerName: "Solscan",
    tokenUrl: solscan.token(report.mint),
  };
}

export function ScoreHeader({ report, score, actions }: { report: AnyReport; score: RiskScore; actions?: React.ReactNode }) {
  const { token, classification } = report;
  const chain = chainInfo(report);
  const risk = RISK[classification.level];
  const symbol = token.symbol ? `$${token.symbol}` : (token.name ?? "Unnamed token");
  const [how, setHow] = useState(false);
  const [more, setMore] = useState(false);
  const summary = report.summary.status === "ok" ? report.summary.data : null;

  return (
    <div className="grid gap-4 rounded-[14px] border border-border bg-surface px-4 py-3 min-[700px]:grid-cols-[minmax(0,1fr)_auto] min-[700px]:items-center min-[1280px]:grid-cols-[minmax(260px,0.9fr)_auto_minmax(0,1.3fr)]">
      <div className="flex min-w-0 items-center gap-4">
        <TokenLogo report={report} />
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 font-display text-[1.6rem] font-bold leading-tight tracking-[-0.01em]">
            <span className="truncate" title={symbol}>{symbol}</span>
            <a href={chain.tokenUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open on ${chain.explorerName}`} className="text-faint hover:text-text">
              <Icon size={17} d={<><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5H5V6h5" /></>} />
            </a>
          </h1>
          <p className="flex min-w-0 items-center gap-2 font-sans text-[0.8rem] text-faint">
            {token.symbol && token.name && <span className="truncate">{token.name}</span>}
            {/* the name gives way first: an address broken over two lines is hard to read */}
            <span className="shrink-0 whitespace-nowrap">
              <AddressChip address={report.mint} href={chain.tokenUrl} label="contract address" />
            </span>
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border-strong px-2.5 py-[3px] text-[0.75rem] text-muted" title={`Chain: ${chain.name}`}>
              <i aria-hidden className="size-2 rounded-full" style={{ background: `linear-gradient(135deg,${chain.colors[0]},${chain.colors[1]})` }} />
              {chain.pill}
            </span>
            <span className="rounded-full border border-border-strong px-2.5 py-[3px] text-[0.75rem] text-muted">{chain.standard}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 border-border min-[700px]:border-l min-[700px]:pl-6">
        <p className="flex items-center gap-1.5 font-mono text-[0.75rem] font-semibold uppercase tracking-[0.1em] text-muted">
          SKEPTIC Risk Score
          <button
            type="button"
            onClick={() => setHow((v) => !v)}
            aria-expanded={how}
            aria-label="How the score is calculated"
            className="text-faint hover:text-text"
          >
            {ICON.info}
          </button>
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <p className="font-display leading-none">
            <span className="text-[2.75rem] font-bold" style={{ color: risk.color }}>
              {score.score}
            </span>
            <span className="text-[1.5rem] font-medium text-faint">/100</span>
            <span className="ml-2 font-mono text-[0.6875rem] font-normal uppercase tracking-[0.08em] text-faint">higher = more risk</span>
          </p>
          <span
            className="inline-flex items-center gap-2 rounded-[9px] border px-3 py-[7px] font-mono text-[0.78rem] font-semibold tracking-[0.05em]"
            style={{ color: risk.color, borderColor: risk.border, background: risk.bg }}
          >
            <Shield />
            {risk.label}
          </span>
        </div>
        <p className="flex flex-wrap gap-x-3 font-mono text-[0.6875rem] text-faint">
          <span title="Report sections that could be read">
            Coverage: {score.coverage.read}/{score.coverage.total} sections
            {!classification.complete && <span className="ml-1.5 rounded border border-dashed border-border-strong px-1">INCOMPLETE</span>}
          </span>
          <span title={utc(report.generatedAt)}>Updated: {ago(report.generatedAt)}</span>
        </p>
        {report.findings.some((f) => f.id === ISSUER_FINDING) && classification.level !== "LOW" && (
          <p className="font-sans text-[0.72rem] leading-snug text-muted" title="The issuer can mint and freeze this stablecoin by design, to issue and redeem it and to follow legal orders.">
            Issuer-controlled stablecoin: the level reflects issuer control, not fraud.
          </p>
        )}
        {!report.findings.some((f) => f.id === ISSUER_FINDING) && report.findings.some((f) => f.id === BRIDGED_FINDING) && classification.level !== "LOW" && (
          <p className="font-sans text-[0.72rem] leading-snug text-muted" title="A bridge mints this copy when the original is locked on its home chain, and burns it on the way back.">
            Bridged token: the level reflects the bridge&apos;s mint control, not fraud.
          </p>
        )}
        {how && <ScoreExplainer level={classification.level} />}
      </div>

      <div className="min-w-0 border-l-2 pl-4 min-[700px]:col-span-2 min-[1280px]:col-span-1" style={{ borderColor: risk.color }}>
        {summary ? (
          <>
            <p className={`font-sans text-[0.84rem] leading-relaxed text-muted ${more ? "" : "line-clamp-2"}`}>
              <span className="mr-1.5 rounded border border-[rgba(96,165,250,.35)] px-1 py-px align-middle font-mono text-[0.58rem] text-[var(--v-inconclusive)]">
                ◆ AI
              </span>
              {summary.text}
            </p>
          </>
        ) : (
          <p className="font-sans text-[0.84rem] leading-relaxed text-muted">{classification.note}</p>
        )}
        <p className="mt-1 font-sans text-[0.7rem] text-faint">
          {summary && (
            <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="mr-2 text-muted hover:text-text">
              {more ? "Show less" : "Read more"}
            </button>
          )}
          Not a recommendation to buy or sell. A low detected risk does not mean a token is safe.
        </p>
        {actions && <div className="mt-2 flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

function ScoreExplainer({ level }: { level: RiskLevel }) {
  const [lo, hi] = BANDS[level];
  return (
    <div className="mt-1 max-w-[380px] rounded-[10px] border border-border bg-surface-2 p-3 text-[0.75rem] leading-relaxed text-muted">
      Points from the findings: moderate 10, elevated 25, high 45; each section that could not be read adds 5. The total is kept inside
      the band of the risk level, so the number never contradicts it ({level}: {lo}–{hi}). A lower score means fewer detected signals, not
      that a token is safe.
    </div>
  );
}

/* ---------------- Risk breakdown ---------------- */

function scoreColor(v: number) {
  return v >= 75 ? "var(--risk-high)" : v >= 50 ? "var(--risk-elevated)" : v >= 25 ? "var(--risk-moderate)" : "var(--risk-low)";
}

export function RiskBreakdown({ score, onOpen }: { score: RiskScore; onOpen: () => void }) {
  return (
    <Panel
      title="Risk Breakdown"
      icon={ICON.bars}
      action={
        <button type="button" onClick={onOpen} className="text-[0.75rem] text-faint hover:text-text">
          Evidence →
        </button>
      }
    >
      <ul className="flex flex-col gap-[7px]">
        {score.sections.map((s) => (
          <li key={s.id} className="grid grid-cols-[92px_minmax(0,1fr)_44px] items-center gap-3 text-[0.8rem]">
            <span className="flex items-center gap-2 text-muted">
              <i aria-hidden className="size-1.5 rounded-full" style={{ background: s.score === null ? "var(--faint)" : scoreColor(s.score) }} />
              {s.label}
            </span>
            <span
              className="h-[9px] rounded-[5px] bg-surface-2"
              role="meter"
              aria-label={`${s.label} risk`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={s.score ?? undefined}
              aria-valuetext={s.score === null ? "not read" : `${s.score} of 100, ${s.signals} signal${s.signals === 1 ? "" : "s"}`}
            >
              {s.score !== null && (
                <i className="block h-full rounded-[5px]" style={{ width: `${Math.max(4, s.score)}%`, background: scoreColor(s.score) }} />
              )}
            </span>
            <span className="text-right font-mono text-[0.8rem]">{s.score === null ? <span className="text-faint">n/a</span> : `${s.score}%`}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* ---------------- Key findings ---------------- */

export function KeyFindings({ report, onOpen }: { report: AnyReport; onOpen: () => void }) {
  const shown = report.findings.slice(0, 6);
  return (
    <Panel
      title="Key Findings"
      icon={ICON.doc}
      action={
        <button type="button" onClick={onOpen} className="text-[0.75rem] text-faint hover:text-text">
          All {report.findings.length} →
        </button>
      }
    >
      {shown.length === 0 ? (
        <p className="font-sans text-[0.84rem] text-faint">The checks that ran produced no findings.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((f) => (
            <li key={f.id} className="flex items-start gap-2.5 text-[0.84rem]">
              <SeverityIcon severity={f.severity} />
              <span className="min-w-0">
                {f.title}
                {report.classification.drivers.includes(f.id) && (
                  <span className="ml-1.5 rounded border border-border-strong px-1 align-middle font-mono text-[0.58rem] tracking-[0.06em] text-muted">
                    SETS LEVEL
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ---------------- Holder distribution (cumulative bars, DESIGN-BRIEF ConcentrationBar) ---------------- */

export function HolderDistribution({ report, onOpen }: { report: AnyReport; onOpen: () => void }) {
  const h = report.sections.holders;
  const total = report.holderCount;
  if (h.status !== "ok")
    return (
      <Panel title="Holder Distribution" icon={ICON.people}>
        <p className="font-sans text-[0.84rem] text-faint">{h.reason}</p>
      </Panel>
    );
  const d = h.data;
  const wallets = d.holders.filter((x) => !x.programControlled);
  const top20 = wallets.slice(0, 20).reduce((s, x) => s + x.pctOfSupply, 0);
  // a "Top N" row only adds something when more than 10 wallets are known (EVM lists 10 holders)
  const rows = [
    { label: "Top 10 wallets", v: d.top10WalletsPct },
    ...(wallets.length > 10 ? [{ label: `Top ${Math.min(20, wallets.length)} wallets`, v: top20 }] : []),
    { label: "Largest wallet", v: d.largestWallet?.pctOfSupply ?? 0 },
  ];
  return (
    <Panel
      title="Holder Distribution"
      icon={ICON.people}
      action={
        <button type="button" onClick={onOpen} className="text-[0.75rem] text-faint hover:text-text">
          Holders →
        </button>
      }
    >
      {total?.status === "ok" && (
        <p className="font-sans mb-2.5 flex items-baseline justify-between border-b border-border pb-2 text-[0.84rem]">
          <span className="text-muted">Total holders</span>
          <span className="font-mono">{total.data.lowerBound ? `≥ ${num(total.data.count)}` : num(total.data.count)}</span>
        </p>
      )}
      <ul className="flex flex-col gap-2.5">
        {rows.map((r) => {
          const level = top10Concentration(r.v);
          const color = level === "ok" ? "var(--accent)" : CONCENTRATION_COLOR[level];
          return (
            <li key={r.label}>
              <div className="mb-1 flex justify-between text-[0.8rem]">
                <span className="text-muted">
                  {r.label}
                </span>
                <b className="font-mono font-medium">{pct(r.v, 1)}</b>
              </div>
              <span className="block h-[7px] rounded bg-surface-2" role="meter" aria-label={r.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.v}>
                <i className="block h-full rounded" style={{ width: `${Math.min(100, r.v)}%`, background: color }} />
              </span>
            </li>
          );
        })}
      </ul>
      <p className="fit-only-tall font-sans mt-2.5 text-[0.7rem] text-faint">Share of supply, measured on the {d.sampled} largest {isEvmReport(report) ? "holders" : "token accounts"}.</p>
    </Panel>
  );
}

/* ---------------- Price & activity (7D) ---------------- */

function fmtPrice(n: number) {
  if (n >= 1) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
  return `$${n.toPrecision(3)}`;
}

function Candles({ data }: { data: PriceHistory }) {
  const c = data.candles;
  const W = 420;
  const H = 130;
  const VH = 30;
  const hi = Math.max(...c.map((x) => x.h));
  const lo = Math.min(...c.map((x) => x.l));
  const vmax = Math.max(...c.map((x) => x.v), 1);
  const step = W / c.length;
  const y = (p: number) => (hi === lo ? H / 2 : 4 + ((hi - p) / (hi - lo)) * (H - 8));
  const last = c[c.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H + VH + 4}`} preserveAspectRatio="none" className="block h-full min-h-[96px] w-full" role="img" aria-label={`7-day price chart, ${c.length} four-hour candles, from ${fmtPrice(c[0].o)} to ${fmtPrice(last.c)}`}>
      {[0.25, 0.5, 0.75].map((g) => (
        <line key={g} x1={0} x2={W} y1={H * g} y2={H * g} stroke="var(--border)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
      ))}
      {c.map((x, i) => {
        const up = x.c >= x.o;
        const col = up ? "var(--risk-low)" : "var(--risk-high)";
        const cx = i * step + step / 2;
        const top = y(Math.max(x.o, x.c));
        const bh = Math.max(1.2, Math.abs(y(x.o) - y(x.c)));
        const vh = (x.v / vmax) * VH;
        return (
          <g key={x.t}>
            <title>{`${new Date(x.t * 1000).toUTCString().slice(5, 22)} UTC · O ${fmtPrice(x.o)} C ${fmtPrice(x.c)} · Vol ${usd(x.v)}`}</title>
            <line x1={cx} x2={cx} y1={y(x.h)} y2={y(x.l)} stroke={col} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            <rect x={cx - step * 0.32} width={step * 0.64} y={top} height={bh} fill={col} rx={0.8} />
            <rect x={cx - step * 0.32} width={step * 0.64} y={H + 4 + VH - vh} height={vh} fill={col} opacity={0.45} />
          </g>
        );
      })}
    </svg>
  );
}

export function PriceActivity({ report, chart }: { report: AnyReport; chart: ApiState<PriceHistory> | null }) {
  const l = report.sections.liquidity;
  const market = l.status === "ok" ? l.data : null;
  const change = chart?.phase === "ok" ? chart.data.changePct : null;
  const head = market ? liquidityHeadline(market) : null;
  const liquidityText = !head
    ? "—"
    : head.kind === "pools"
      ? `${head.partial ? "≥ " : ""}${usd(head.usd)}`
      : head.kind === "curve"
        ? `${num(head.amount, 2)} ${head.symbol} in curve`
        : "not reported";
  // Solana only: an EVM token's supply is read on its one chain, its market cap from DexScreener
  const solanaValue = market && !isEvmReport(report) ? solanaValueBelowMarketCap(market, report.token.supply) : null;
  return (
    <Panel
      title={
        <>
          Price &amp; Activity <span className="font-sans text-[0.8rem] font-normal text-faint">(7D)</span>
        </>
      }
      icon={ICON.trend}
      busy={chart?.phase === "loading"}
      action={
        chart?.phase === "ok" ? (
          <a href={chart.data.url} target="_blank" rel="noopener noreferrer" className="font-mono text-[0.6875rem] text-faint hover:text-text">
            GeckoTerminal ↗
          </a>
        ) : undefined
      }
    >
      <div className="grid h-full items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(150px,auto)]">
        <div className="h-full min-h-[96px] min-w-0">
          {chart === null ? (
            <p className="font-sans py-10 text-center text-[0.84rem] text-faint">No DEX pool found, so there is no price history.</p>
          ) : chart.phase === "loading" ? (
            <Skeleton lines={5} />
          ) : chart.phase === "error" ? (
            <p className="font-sans py-10 text-center text-[0.84rem] text-faint">{chart.error.message}</p>
          ) : (
            <Candles data={chart.data} />
          )}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[0.8rem]">
          {change !== null && (
            <dd className="col-span-2 font-display text-[1.75rem] font-bold leading-none" style={{ color: change >= 0 ? "var(--risk-low)" : "var(--risk-high)" }}>
              {change >= 0 ? "+" : ""}
              {change.toFixed(1)}%
            </dd>
          )}
          <dt className="text-muted">Price</dt>
          <dd className="text-right font-mono">{market?.priceUsd != null ? fmtPrice(market.priceUsd) : "—"}</dd>
          <dt className="text-muted">Vol 24h</dt>
          <dd className="text-right font-mono">{market?.volume24hUsd != null ? `${liquidityIsPartial(market) ? "≥ " : ""}${usd(market.volume24hUsd)}` : "—"}</dd>
          <dt className="text-muted">MC</dt>
          <dd className="text-right font-mono">{market?.marketCapUsd != null ? usd(market.marketCapUsd) : "—"}</dd>
          {solanaValue !== null && (
            <>
              <dt className="text-muted" title="DexScreener's market cap is above this, so it counts supply outside Solana too.">
                On Solana
              </dt>
              <dd className="text-right font-mono" title="Supply on Solana × price">
                {usd(solanaValue)}
              </dd>
            </>
          )}
          <dt className="text-muted">Liquidity</dt>
          <dd className="text-right font-mono">{liquidityText}</dd>
        </dl>
      </div>
    </Panel>
  );
}

/* ---------------- Related intelligence ---------------- */

function RelRow({ label, value, onClick, tone, note }: { label: string; value: React.ReactNode; onClick: () => void; tone?: string; note?: string }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-3 border-b border-border py-2.5 text-left text-[0.84rem] last:border-none hover:text-text"
      >
        <span className="min-w-0 flex-1 text-muted">
          {label}
          {note && <span className="ml-1.5 rounded border border-[rgba(234,179,8,.35)] px-1 font-mono text-[0.58rem] text-[var(--risk-moderate)]">{note}</span>}
        </span>
        <b className="font-mono font-semibold" style={tone ? { color: tone } : undefined}>
          {value}
        </b>
        <span aria-hidden className="text-faint">
          ›
        </span>
      </button>
    </li>
  );
}

export function RelatedIntel({
  devDna,
  shadow,
  openDna,
  openShadow,
}: {
  devDna: ApiState<DevDnaReport>;
  shadow: ApiState<ShadowHoldersReport>;
  openDna: () => void;
  openShadow: () => void;
}) {
  const pending = <span className="text-faint">…</span>;
  const na = <span className="text-faint">n/a</span>;

  let linked: React.ReactNode = pending;
  let funded: React.ReactNode = pending;
  if (shadow.phase === "ok") {
    linked = new Set(shadow.data.clusters.flatMap((c) => c.wallets)).size;
    funded = shadow.data.deployerFunded?.wallets.length ?? 0;
  } else if (shadow.phase === "error") linked = funded = na;

  let others: React.ReactNode = pending;
  if (devDna.phase === "ok") {
    const dep = devDna.data.sections.deployments;
    others = dep.status === "ok" ? `${dep.data.deployments.filter((d) => d.mint !== devDna.data.subject.inputMint).length}${devDna.data.coverage.complete ? "" : "+"}` : na;
  } else if (devDna.phase === "error") others = na;

  return (
    <Panel title="Related Intelligence" icon={ICON.graph}>
      <ul>
        <RelRow label="Linked holder wallets" note="POTENTIAL" value={linked} onClick={openShadow} tone={typeof linked === "number" && linked > 0 ? "var(--risk-moderate)" : undefined} />
        <RelRow label="Holders funded by deployer" value={funded} onClick={openShadow} tone={typeof funded === "number" && funded > 0 ? "var(--accent)" : undefined} />
        <RelRow label="Other tokens by deployer" value={others} onClick={openDna} />
      </ul>
    </Panel>
  );
}

/* ---------------- Case files ---------------- */

export function CaseFilePanel({ report, children }: { report: InvestigationReport; children: React.ReactNode }) {
  const name = report.token.symbol ?? report.token.name ?? "Token";
  return (
    <Panel title="Case Files" icon={ICON.folder}>
      <div className="flex items-center gap-3.5">
        <Image src="/art/case-file.webp" alt="" width={110} height={62} className="h-[50px] w-[88px] shrink-0 rounded-[8px] object-cover" />
        <div className="min-w-0">
          <p className="line-clamp-2 font-display text-[0.95rem] font-semibold leading-snug">{name} — Investigation Report</p>
          <p className="font-sans text-[0.75rem] text-faint">Generated {ago(report.generatedAt)}</p>
        </div>
      </div>
      <div className="mt-3">{children}</div>
    </Panel>
  );
}

export { riskScore };
