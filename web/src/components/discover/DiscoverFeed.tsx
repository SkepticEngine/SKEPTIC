"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import type { DiscoverFeed as Feed, DiscoverItem, Field, UtilitySignal } from "@/lib/discover/types";
import { DEX_POOL_CAP, formatReserve, POOL_CAP_NOTE } from "@/lib/investigate/liquidity";
import type { Severity } from "@/lib/investigate/types";
import { ago, compact, duration, num, pct, safeHref, short, usd, utc } from "@/components/investigate/format";
import { AddressChip, ErrorBox, Skeleton } from "@/components/investigate/ui";
import { useApi } from "@/components/investigate/useApi";
import { VerificationBadge } from "@/components/utility/VerificationBadge";

type SignalKind = UtilitySignal["kind"];
type Filter = "all" | SignalKind;

/** Utility Discovery categories (spec Part 3), in the spec's order. */
const SIGNALS: { kind: SignalKind; label: string; chip: string }[] = [
  { kind: "public-app", label: "Public application detected", chip: "Public app" },
  { kind: "demo", label: "Accessible demo available", chip: "Demo" },
  { kind: "github-repo", label: "GitHub repository identified", chip: "GitHub repo" },
  { kind: "recent-activity", label: "Recent development activity", chip: "Recent commits" },
  { kind: "verification-report", label: "Previous verification report available", chip: "Verification report" },
];
const SIGNAL = Object.fromEntries(SIGNALS.map((s) => [s.kind, s])) as Record<SignalKind, (typeof SIGNALS)[number]>;

const hasSignal = (item: DiscoverItem, kind: SignalKind) =>
  item.utility.status === "checked" && item.utility.signals.some((s) => s.kind === kind);

/** /app/discover client: the live feed, Utility Discovery filter, table (wide) or cards (narrow). */
export function DiscoverFeed() {
  const feed = useApi<Feed>("/api/discover");
  const [filter, setFilter] = useState<Filter>("all");
  const [ageMax, setAgeMax] = useState<AgeFilter>("any");
  const [risk, setRisk] = useState<RiskFilter>("any");

  const items = feed.phase === "ok" ? feed.data.items : [];
  const counts = Object.fromEntries(SIGNALS.map((s) => [s.kind, items.filter((it) => hasSignal(it, s.kind)).length])) as Record<
    SignalKind,
    number
  >;
  const byUtility = filter === "all" ? items : items.filter((it) => hasSignal(it, filter));
  const shown = byUtility.filter((it) => matchesAge(it, ageMax) && matchesRisk(it, risk));
  const narrowed = ageMax !== "any" || risk !== "any";

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-[14px] border border-border bg-surface p-4 sm:px-[22px]">
        {/* On phones: a one-line description, and filters with no tokens are hidden (the active one always shows). */}
        <div className="flex items-start justify-between gap-3 sm:flex-wrap">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold">Utility Discovery</h2>
            <p className="mt-1 max-w-2xl text-[0.8125rem] text-muted max-sm:hidden">
              Tokens whose latest stored Proof of Utility report shows observable product-related evidence. Only
              reports run for the token&apos;s mint count.
            </p>
            <p className="mt-0.5 text-[0.8125rem] text-muted sm:hidden">Tokens with product evidence.</p>
          </div>
          <RefreshButton
            busy={feed.phase === "loading"}
            onClick={feed.retry}
            generatedAt={feed.phase === "ok" ? feed.data.generatedAt : null}
            cached={feed.phase === "ok" ? feed.data.meta.cached : false}
          />
        </div>
        <div role="tablist" aria-label="Utility evidence filter" className="mt-3 flex flex-wrap gap-2 sm:mt-3.5">
          <Chip on={filter === "all"} onClick={() => setFilter("all")} label="All" count={feed.phase === "ok" ? items.length : null} />
          {SIGNALS.map((s) => (
            <Chip
              key={s.kind}
              on={filter === s.kind}
              onClick={() => setFilter(s.kind)}
              label={s.label}
              short={s.chip}
              count={feed.phase === "ok" ? counts[s.kind] : null}
              hideOnPhone={(feed.phase !== "ok" || counts[s.kind] === 0) && filter !== s.kind}
            />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-dashed border-border pt-3 text-[0.8125rem]">
          <Picker label="Token age" value={ageMax} onChange={(v) => setAgeMax(v as AgeFilter)} options={AGE_OPTIONS} />
          <Picker label="Last scan" value={risk} onChange={(v) => setRisk(v as RiskFilter)} options={RISK_OPTIONS} />
          {feed.phase === "ok" && narrowed && (
            <span className="font-mono text-[0.6875rem] text-faint">
              {shown.length} of {byUtility.length} shown ·{" "}
              <button
                type="button"
                onClick={() => {
                  setAgeMax("any");
                  setRisk("any");
                }}
                className="text-accent hover:underline"
              >
                clear
              </button>
            </span>
          )}
        </div>
      </section>

      {feed.phase === "loading" && (
        <section className="rounded-[14px] border border-border bg-surface p-5" aria-busy="true">
          <Skeleton lines={8} />
          <p className="mt-3 font-mono text-[0.6875rem] text-faint">
            Reading market and on-chain data. A cold feed takes up to a minute; later loads are cached.
          </p>
        </section>
      )}

      {feed.phase === "error" && (
        <ErrorBox title="Feed unavailable" message={feed.error.message} onRetry={feed.retry} />
      )}

      {feed.phase === "ok" &&
        (shown.length === 0 ? (
          narrowed && byUtility.length > 0 ? (
            <section className="rounded-[14px] border border-dashed border-border-strong bg-surface p-5 text-[0.875rem] text-muted">
              <p className="font-display text-base font-semibold text-text">No tokens match these filters</p>
              <p className="mt-1">
                Try a longer age or another scan result. &ldquo;Last scan&rdquo; only knows tokens someone has investigated on the free tier.
              </p>
            </section>
          ) : (
            <EmptyState filter={filter} total={items.length} />
          )
        ) : (
          <>
            <FeedTable items={shown} />
            <div className="flex flex-col gap-3.5 min-[1280px]:hidden">
              {shown.map((it) => (
                <FeedCard key={it.mint} item={it} />
              ))}
            </div>
          </>
        ))}

      {feed.phase === "ok" && <FeedNotes feed={feed.data} />}
    </div>
  );
}

/* ---------- controls ---------- */

function Chip({
  on,
  onClick,
  label,
  short,
  count,
  hideOnPhone = false,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  /** Shorter label used on phones. */
  short?: string;
  count: number | null;
  hideOnPhone?: boolean;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[0.8125rem] transition-colors ${
        on ? "border-accent bg-accent-dim text-text" : "border-border text-muted hover:border-border-strong hover:text-text"
      } ${hideOnPhone ? "max-sm:hidden" : ""}`}
    >
      {short ? (
        <>
          <span className="max-sm:hidden">{label}</span>
          <span className="sm:hidden">{short}</span>
        </>
      ) : (
        label
      )}
      {count !== null && <span className="font-mono text-[0.6875rem] text-faint">{count}</span>}
    </button>
  );
}

function RefreshButton({
  busy,
  onClick,
  generatedAt,
  cached,
}: {
  busy: boolean;
  onClick: () => void;
  generatedAt: string | null;
  cached: boolean;
}) {
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        className="rounded-[8px] border border-border-strong px-3 py-1.5 text-[0.8125rem] font-semibold transition-colors hover:border-muted disabled:opacity-50"
      >
        {busy ? "Loading…" : "Refresh"}
      </button>
      {generatedAt && (
        <span className="font-mono text-[0.6875rem] text-faint max-sm:hidden" title={utc(generatedAt)}>
          feed built {ago(generatedAt)}
          {cached ? " · cached" : ""}
        </span>
      )}
    </div>
  );
}

type AgeFilter = "any" | "1" | "6" | "24";
type RiskFilter = "any" | "LOW" | "MODERATE" | "ELEVATED" | "HIGH" | "none";

const AGE_OPTIONS: { value: AgeFilter; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "1", label: "Under 1 hour" },
  { value: "6", label: "Under 6 hours" },
  { value: "24", label: "Under 24 hours" },
];
const RISK_OPTIONS: { value: RiskFilter; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "LOW", label: "Low risk" },
  { value: "MODERATE", label: "Moderate risk" },
  { value: "ELEVATED", label: "Elevated risk" },
  { value: "HIGH", label: "High risk" },
  { value: "none", label: "Not scanned yet" },
];

/**
 * Token age, from the mint's creation on chain (the earliest DexScreener pair only when the
 * creation cannot be read). A token whose age is unknown is kept only under "Any".
 */
function matchesAge(item: DiscoverItem, max: AgeFilter): boolean {
  if (max === "any") return true;
  return item.age.status === "ok" && item.age.data.ageHours <= Number(max);
}

/** The latest public scan's level, or "none" for tokens nobody has scanned on the free tier. */
function matchesRisk(item: DiscoverItem, r: RiskFilter): boolean {
  if (r === "any") return true;
  if (r === "none") return item.scan === null;
  return item.scan?.level === r;
}

function Picker({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="font-mono text-[0.625rem] uppercase tracking-[0.1em] text-faint">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`rounded-[8px] border bg-surface-2 px-2.5 py-1.5 text-[0.8125rem] outline-none focus:border-accent ${
          value === "any" ? "border-border text-muted" : "border-accent text-text"
        }`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function EmptyState({ filter, total }: { filter: Filter; total: number }) {
  if (filter === "all" || total === 0) {
    return (
      <section className="rounded-[14px] border border-border bg-surface p-5 text-[0.875rem] text-muted">
        The sources returned no tokens right now. Refresh in a minute.
      </section>
    );
  }
  return (
    <section className="rounded-[14px] border border-dashed border-border-strong bg-surface p-5 text-[0.875rem] text-muted">
      <p className="font-display text-base font-semibold text-text">No matches for “{SIGNAL[filter].label}”</p>
      <p className="mt-1">
        None of the {total} listed tokens has a stored Proof of Utility report with this signal yet. This says nothing
        about the projects themselves: most have simply not been checked.
      </p>
      <Link href="/app/verify" className="mt-3 inline-block font-semibold text-accent hover:underline">
        Run a Proof of Utility check →
      </Link>
    </section>
  );
}

function FeedNotes({ feed }: { feed: Feed }) {
  return (
    <section className="rounded-[14px] border border-border bg-surface p-4 text-[0.75rem] text-faint sm:px-[22px]">
      <p className="font-sans text-[0.8125rem] font-semibold text-muted">
        Listing does not imply endorsement or guaranteed legitimacy.
      </p>
      <ul className="mt-2 flex list-disc flex-col gap-1 pl-4">
        {feed.meta.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <p className="mt-3 border-t border-dashed border-border pt-3">{feed.disclaimer}</p>
    </section>
  );
}

/* ---------- table (≥1280px) ---------- */

/* Tighter cells below 1440 px: at 1280 the eight columns must fit without sideways scrolling. */
const CELL_X = "px-1.5 min-[1440px]:px-2";
const TH = `${CELL_X} py-2.5 text-left font-mono text-[0.625rem] font-normal uppercase tracking-[0.1em] text-faint`;
const TD = `${CELL_X} py-3 align-top`;

function FeedTable({ items }: { items: DiscoverItem[] }) {
  return (
    <div className="hidden overflow-x-auto rounded-[14px] border border-border bg-surface min-[1280px]:block">
      <table className="w-full text-[0.8125rem]">
        <thead className="border-b border-border">
          <tr>
            <th className={TH}>Token</th>
            <th className={TH} title="Token age counts from the token's creation on chain.">
              Detected · Token age
            </th>
            <th className={TH}>Liquidity</th>
            <th className={TH}>Holders</th>
            <th className={TH}>Activity 24h</th>
            <th className={TH} title="Count and severity of individual checks. Not a risk level.">
              Risk
            </th>
            <th className={TH}>Utility</th>
            <th className={TH}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <Fragment key={it.mint}>
            <tr className={`${it.scan ? "" : "border-b border-border"} hover:bg-surface-2/40`}>
              <td className={`${TD} w-[200px] max-w-[200px]`}>
                <TokenCell item={it} />
                {it.links.length > 0 && (
                  <div className="mt-2 pl-[42px]">
                    <Links item={it} max={3} />
                  </div>
                )}
              </td>
              <td className={TD}>
                <Detected item={it} />
                <span className="mt-1 block text-[0.6875rem] text-faint">
                  <FieldView field={it.age}>{(a) => <>pair <AgeValue age={a} /></>}</FieldView>
                </span>
              </td>
              <td className={`${TD} min-w-[96px]`}>
                <FieldView field={it.liquidity}>{(l) => <LiquidityValue liq={l} />}</FieldView>
              </td>
              <td className={TD}>
                <FieldView field={it.holders}>{(h) => <HoldersValue h={h} />}</FieldView>
              </td>
              <td className={TD}>
                <FieldView field={it.market}>{(m) => <MarketValue m={m} partial={poolListFull(it)} />}</FieldView>
              </td>
              <td className={`${TD} w-[120px]`}>
                <FieldView field={it.riskIndicators}>{(f) => <RiskIndicators findings={f} mint={it.mint} />}</FieldView>
              </td>
              <td className={`${TD} w-[150px] min-w-[120px] min-[1440px]:min-w-[140px]`}>
                <UtilityCell item={it} compact />
              </td>
              <td className={`${TD} text-right`}>
                <Actions item={it} />
              </td>
            </tr>
            {it.scan && (
              <tr className="border-b border-border">
                <td colSpan={8} className="px-2 pb-3 pt-0">
                  <div className="pl-[42px]">
                    <ScanVerdictLine item={it} />
                  </div>
                </td>
              </tr>
            )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- card (<1280px) ---------- */

function FeedCard({ item }: { item: DiscoverItem }) {
  const rows: { k: string; v: React.ReactNode }[] = [
    { k: "Detected", v: <Detected item={item} /> },
    { k: "Token age", v: <FieldView field={item.age}>{(a) => <AgeValue age={a} />}</FieldView> },
    { k: "Liquidity", v: <FieldView field={item.liquidity}>{(l) => <LiquidityValue liq={l} />}</FieldView> },
    { k: "Holders", v: <FieldView field={item.holders}>{(h) => <HoldersValue h={h} />}</FieldView> },
    { k: "Activity 24h", v: <FieldView field={item.market}>{(m) => <MarketValue m={m} partial={poolListFull(item)} />}</FieldView> },
    {
      k: "Risk indicators",
      v: <FieldView field={item.riskIndicators}>{(f) => <RiskIndicators findings={f} mint={item.mint} />}</FieldView>,
    },
  ];
  return (
    <article className="rounded-[14px] border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TokenCell item={item} />
        <Actions item={item} />
      </div>
      {item.scan && (
        <div className="mt-3 rounded-[10px] border border-border bg-surface-2/60 px-3 py-2.5">
          <ScanVerdictLine item={item} />
        </div>
      )}
      <dl className="mt-3 grid grid-cols-1 gap-x-5 sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.k} className="flex justify-between gap-3 border-b border-dashed border-border py-2 text-[0.8125rem]">
            <dt className="shrink-0 text-muted">{r.k}</dt>
            <dd className="min-w-0 text-right">{r.v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex flex-col gap-3">
        <div>
          <p className="mb-1.5 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-faint">Utility evidence</p>
          <UtilityCell item={item} />
        </div>
        {item.links.length > 0 && (
          <div>
            <p className="mb-1.5 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-faint">Project links</p>
            <Links item={item} />
          </div>
        )}
      </div>
    </article>
  );
}

/* ---------- cells ---------- */

/** A Field that may be unavailable: show its reason, never a placeholder number. */
function FieldView<T>({ field, children }: { field: Field<T>; children: (data: T) => React.ReactNode }) {
  if (field.status === "ok") return <>{children(field.data)}</>;
  return (
    <span className="block max-w-[200px] text-[0.75rem] leading-snug text-faint" title={field.reason}>
      <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em]">Unavailable</span>
      <span className="line-clamp-3 block">{field.reason}</span>
    </span>
  );
}

function TokenCell({ item }: { item: DiscoverItem }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      {item.icon ? (
        // eslint-disable-next-line @next/next/no-img-element -- token icon from DexScreener's CDN, any host
        <img src={item.icon} alt="" loading="lazy" className="size-8 shrink-0 rounded-full bg-surface-2 object-cover" />
      ) : (
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-2 font-mono text-[0.625rem] text-faint">
          ?
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate font-display font-semibold">{item.symbol ?? short(item.mint)}</p>
        <p className="truncate text-[0.75rem] text-muted" title={item.name ?? undefined}>
          {item.name ?? "Name not reported"}
        </p>
        <div className="text-[0.6875rem]">
          <AddressChip address={item.mint} label="mint address" />
        </div>
      </div>
    </div>
  );
}

const SOURCE_LABEL: Record<DiscoverItem["detection"]["source"], string> = {
  "dexscreener-profile": "DEX profile",
  "dexscreener-community-takeover": "Takeover (CTO)",
};

function Detected({ item }: { item: DiscoverItem }) {
  return (
    <span className="flex flex-col whitespace-nowrap">
      <span className="font-mono" title={`First seen by SKEPTIC ${utc(item.detection.firstSeenAt)}`}>
        {ago(item.detection.firstSeenAt)}
      </span>
      <a
        href={item.detection.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[0.6875rem] text-faint hover:text-text hover:underline"
      >
        {SOURCE_LABEL[item.detection.source]} ↗
      </a>
    </span>
  );
}

function AgeValue({ age }: { age: Extract<DiscoverItem["age"], { status: "ok" }>["data"] }) {
  return (
    <span
      className="font-mono whitespace-nowrap"
      title={
        age.source === "mint-creation" && age.since
          ? `Token created ${utc(age.since)}`
          : `Creation time not readable; earliest DexScreener pair ${utc(age.since ?? age.firstPairAt)}`
      }
    >
      {duration(age.ageHours)}
    </span>
  );
}

/** True when this token's pool list is full, so its liquidity and volume are minimums. */
const poolListFull = (item: DiscoverItem) => item.liquidity.status === "ok" && item.liquidity.data.poolCount >= DEX_POOL_CAP;

function LiquidityValue({ liq }: { liq: Extract<DiscoverItem["liquidity"], { status: "ok" }>["data"] }) {
  const curve = liq.bondingCurve && !liq.bondingCurve.complete ? liq.bondingCurve : null;
  const full = liq.poolCount >= DEX_POOL_CAP;
  const priced = liq.dexLiquidityUsd > 0;
  // A zero total means no pool reports liquidity, never "$0": show the curve reserve, or say so.
  const inCurve = !priced && curve && curve.quoteAmount != null ? `${formatReserve(curve.quoteAmount)} ${curve.quoteSymbol}` : null;
  const main = priced
    ? `${full ? "≥ " : ""}${usd(liq.dexLiquidityUsd)}`
    : (inCurve ?? (liq.poolCount === 0 ? "no pool listed" : "not reported"));
  return (
    <span className="flex flex-col" title={full ? POOL_CAP_NOTE : undefined}>
      {/* words may wrap, figures may not: the table has no width to spare */}
      <span className={priced || inCurve ? "font-mono whitespace-nowrap" : "text-[0.75rem] text-faint"}>{main}</span>
      <span className="text-[0.6875rem] text-faint">
        {liq.poolCount}
        {full ? "+" : ""} pool{liq.poolCount === 1 ? "" : "s"}
        {liq.largestPool ? ` · ${liq.largestPool.dex}` : ""}
      </span>
      {curve && (
        <span className="whitespace-normal text-[0.6875rem] text-faint" title={`pump.fun bonding curve ${curve.address}`}>
          {inCurve
            ? "in curve"
            : `on curve${curve.quoteAmount != null ? `: ${formatReserve(curve.quoteAmount)} ${curve.quoteSymbol}` : ` (quoted in ${curve.quoteSymbol})`}`}
        </span>
      )}
    </span>
  );
}

function HoldersValue({ h }: { h: Extract<DiscoverItem["holders"], { status: "ok" }>["data"] }) {
  return (
    <span className="font-mono whitespace-nowrap" title={`Counted ${utc(h.countedAt)} from the token accounts on-chain`}>
      {h.lowerBound ? `at least ${num(h.count)}` : num(h.count)}
    </span>
  );
}

function MarketValue({ m, partial }: { m: Extract<DiscoverItem["market"], { status: "ok" }>["data"]; partial: boolean }) {
  const tx = m.txns.h24;
  const change = m.priceChangePct.h24;
  return (
    <span className="flex flex-col">
      <span className="font-mono whitespace-nowrap">{m.volume.h24 === null ? "no volume data" : `${partial ? "≥ " : ""}${usd(m.volume.h24)} vol`}</span>
      <span className="text-[0.6875rem] text-faint">
        {tx ? `${compact(tx.buys)} buys / ${compact(tx.sells)} sells` : "no transaction counts"}
      </span>
      <span
        className={`font-mono text-[0.6875rem] ${
          change === null ? "text-faint" : change >= 0 ? "text-[var(--risk-low)]" : "text-[var(--risk-high)]"
        }`}
      >
        {change === null ? "no price change data" : `${change >= 0 ? "+" : ""}${pct(change, 1)} price`}
      </span>
    </span>
  );
}

const SEV_ORDER: Severity[] = ["high", "elevated", "moderate", "info", "ok"];
const SEV_STYLE: Record<Severity, { text: string; cls: string }> = {
  high: { text: "high", cls: "text-[var(--risk-high)]" },
  elevated: { text: "elevated", cls: "text-[var(--risk-elevated)]" },
  moderate: { text: "moderate", cls: "text-[var(--risk-moderate)]" },
  info: { text: "info", cls: "text-muted" },
  ok: { text: "ok", cls: "text-[var(--risk-low)]" },
};

/** Count and severity of the engine's cheap findings. Deliberately not a risk level. */
const LEVEL_STYLE: Record<NonNullable<DiscoverItem["scan"]>["level"], string> = {
  LOW: "var(--risk-low)",
  MODERATE: "var(--risk-moderate)",
  ELEVATED: "var(--risk-elevated)",
  HIGH: "var(--risk-high)",
};

/** Price now against the price at scan time, in percent (null when either is unknown). */
export function changeSinceScan(item: DiscoverItem): number | null {
  const then = item.scan?.priceUsd ?? null;
  const now = item.market.status === "ok" ? item.market.data.priceUsd : null;
  if (!then || now === null || then <= 0) return null;
  return ((now - then) / then) * 100;
}

/**
 * The latest public Investigate scan of the token, in one line: level and score, the
 * finding that drives it, when it was read, and how far the price has moved since, so an
 * old result is never mistaken for a current one.
 */
function ScanVerdictLine({ item }: { item: DiscoverItem }) {
  const s = item.scan;
  if (!s) return null;
  const color = LEVEL_STYLE[s.level];
  const change = changeSinceScan(item);
  return (
    <Link href={`/app/investigate/${item.mint}`} className="group flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.75rem]">
      <span
        className="inline-flex items-center gap-1.5 rounded-full border px-2 py-px font-mono text-[0.6875rem] font-semibold"
        style={{ color, borderColor: `color-mix(in srgb, ${color} 45%, transparent)` }}
      >
        <i aria-hidden className="size-1.5 rounded-full" style={{ background: color }} />
        {s.level} {s.score}
      </span>
      {s.line && <span className="min-w-0 text-muted group-hover:text-text">{s.line}</span>}
      <span className="font-mono text-[0.6875rem] text-faint" title={utc(s.scannedAt)}>
        scanned {ago(s.scannedAt)}
        {change !== null && Math.abs(change) >= 0.1 && (
          <>
            {" · price "}
            <span className={change > 0 ? "text-[var(--risk-low)]" : "text-[var(--risk-high)]"}>
              {change > 0 ? "+" : "−"}
              {Math.abs(change) >= 1000 ? compact(Math.abs(change)) : Math.abs(change).toFixed(1)}%
            </span>
            {" since"}
          </>
        )}
      </span>
    </Link>
  );
}

function RiskIndicators({ findings, mint }: { findings: { severity: Severity; title: string }[]; mint: string }) {
  const by = new Map<Severity, number>();
  for (const f of findings) by.set(f.severity, (by.get(f.severity) ?? 0) + 1);
  const flagged = findings.filter((f) => f.severity !== "ok" && f.severity !== "info");
  const tooltip = findings.map((f) => `[${f.severity}] ${f.title}`).join("\n");
  return (
    <Link href={`/app/investigate/${mint}`} title={tooltip} className="flex flex-col hover:underline">
      <span className="font-mono whitespace-nowrap">{flagged.length ? `${flagged.length} flagged` : "none flagged"}</span>
      <span className="text-[0.6875rem] text-faint">of {findings.length} checks</span>
      <span className="text-[0.6875rem]">
        {SEV_ORDER.filter((s) => by.get(s)).map((s, i) => (
          <Fragment key={s}>
            {i > 0 && <span className="text-faint"> · </span>}
            <span className={`whitespace-nowrap ${SEV_STYLE[s].cls}`}>
              {by.get(s)} {SEV_STYLE[s].text}
            </span>
          </Fragment>
        ))}
      </span>
    </Link>
  );
}

function linkLabel(l: DiscoverItem["links"][number]): string {
  if (l.type === "website") {
    try {
      return new URL(l.url).hostname.replace(/^www\./, "");
    } catch {
      return "website";
    }
  }
  return l.label || l.type;
}

function Links({ item, max }: { item: DiscoverItem; max?: number }) {
  if (!item.links.length) return <span className="text-[0.75rem] text-faint">No links published</span>;
  const shown = max ? item.links.slice(0, max) : item.links;
  const hidden = item.links.slice(shown.length);
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((l) => (
        <a
          key={l.url}
          href={safeHref(l.url)}
          target="_blank"
          rel="noopener noreferrer nofollow"
          title={`${l.url} (supplied by the team, unverified)`}
          className="max-w-[120px] truncate rounded-[5px] border border-border px-[7px] py-[3px] font-mono text-[0.6875rem] text-faint transition-colors hover:border-muted hover:text-text"
        >
          {linkLabel(l)}
        </a>
      ))}
      {hidden.length > 0 && (
        <span
          title={hidden.map(linkLabel).join(", ")}
          className="rounded-[5px] px-[5px] py-[3px] font-mono text-[0.6875rem] text-faint"
        >
          +{hidden.length}
        </span>
      )}
    </span>
  );
}

function UtilityCell({ item, compact = false }: { item: DiscoverItem; compact?: boolean }) {
  const u = item.utility;
  if (u.status === "not_checked") {
    return (
      <span className="flex flex-col gap-1 text-[0.75rem]">
        <span className="text-faint" title={u.reason}>
          {compact ? "Not checked yet" : u.reason}
        </span>
        <Link href={`/app/verify?mint=${encodeURIComponent(item.mint)}`} className="font-semibold text-accent hover:underline">
          Run a check →
        </Link>
      </span>
    );
  }
  return (
    <span className="flex flex-col items-start gap-1.5">
      {u.reportUrl ? (
        <Link href={u.reportUrl} title={`Report ${utc(u.checkedAt)}`} className="hover:opacity-80">
          <VerificationBadge label={u.classification} size="sm" />
        </Link>
      ) : (
        <VerificationBadge label={u.classification} size="sm" />
      )}
      <span className="flex flex-wrap gap-1">
        {u.signals.map((s) => (
          <SignalBadge key={s.kind} signal={s} />
        ))}
        {u.liveTest && (
          <span
            className={`rounded-[5px] border px-[7px] py-[3px] font-mono text-[0.6875rem] ${
              u.liveTest === "passed" ? "border-[rgba(34,197,94,.4)] text-[var(--risk-low)]" : "border-border text-faint"
            }`}
          >
            Live Test {u.liveTest}
          </span>
        )}
      </span>
      <span className="font-mono text-[0.625rem] text-faint">checked {ago(u.checkedAt)}</span>
    </span>
  );
}

function SignalBadge({ signal }: { signal: UtilitySignal }) {
  const href = signal.evidence[0]?.url;
  const internal = href?.startsWith("/");
  const title = `${SIGNAL[signal.kind].label}: ${signal.labels.join("; ")}`;
  // "Verification report" only says a report exists (whatever its result): neutral grey,
  // a link arrow instead of a check mark, so it never reads as "verified".
  const neutral = signal.kind === "verification-report";
  const cls = `inline-flex items-center gap-1 whitespace-nowrap rounded-[5px] border px-[7px] py-[3px] font-mono text-[0.6875rem] transition-colors ${
    neutral
      ? "border-border text-muted hover:border-border-strong hover:text-text"
      : "border-[rgba(34,197,94,.35)] text-[var(--risk-low)] hover:border-[var(--risk-low)]"
  }`;
  const label = neutral ? (
    <>
      {SIGNAL[signal.kind].chip} <span aria-hidden>↗</span>
    </>
  ) : (
    <>
      <span aria-hidden>✓</span> {SIGNAL[signal.kind].chip}
    </>
  );
  if (!href) return <span className={cls} title={title}>{label}</span>;
  return internal ? (
    <Link href={href} title={title} className={cls}>
      {label}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" title={title} className={cls}>
      {label}
    </a>
  );
}

function Actions({ item }: { item: DiscoverItem }) {
  return (
    <span className="inline-flex flex-col items-stretch gap-1.5">
      <Link
        href={`/app/investigate/${item.mint}`}
        className="rounded-[8px] bg-accent px-3 py-1.5 text-center text-[0.8125rem] font-semibold text-white transition-opacity hover:opacity-90"
      >
        Investigate
      </Link>
      <Link
        href={`/app/verify?mint=${encodeURIComponent(item.mint)}`}
        className="rounded-[8px] border border-border-strong px-3 py-1.5 text-center text-[0.75rem] text-muted transition-colors hover:border-muted hover:text-text"
      >
        Verify
      </Link>
    </span>
  );
}
