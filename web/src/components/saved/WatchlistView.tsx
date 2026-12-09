"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RiskBadge } from "@/components/investigate/RiskBadge";
import { ago, num, pct, short, usd, utc, validateAddress } from "@/components/investigate/format";
import type { WatchItem } from "@/lib/saved";
import type { WatchMarket } from "@/app/api/watchlist/market/route";

/** The signed-in wallet's watchlist: add a token, refresh its research by hand, remove it. */
export function WatchlistView() {
  const [items, setItems] = useState<WatchItem[] | null>(null);
  const [limit, setLimit] = useState(5);
  const [tier, setTier] = useState("FREE");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<Record<string, "refresh" | "remove">>({});
  const [rowError, setRowError] = useState<Record<string, string>>({});
  /** Live price, 24h change and logo per mint (DexScreener, read on every visit). */
  const [markets, setMarkets] = useState<Record<string, WatchMarket>>({});

  function loadMarkets() {
    fetch("/api/watchlist/market", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { markets: Record<string, WatchMarket> } | null) => d && setMarkets(d.markets))
      .catch(() => {});
  }

  async function api(url: string, method = "GET", body?: unknown) {
    const res = await fetch(url, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data?.message === "string" ? data.message : `Request failed (${res.status}).`);
    return data;
  }

  useEffect(() => {
    let alive = true;
    api("/api/watchlist")
      .then((d: { items: WatchItem[]; limit: number; tier: string }) => {
        if (!alive) return;
        setItems(d.items);
        setLimit(d.limit);
        setTier(d.tier);
        if (d.items.length) loadMarkets();
      })
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : "The watchlist could not be loaded."));
    return () => {
      alive = false;
    };
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const mint = input.trim();
    const problem = validateAddress(mint);
    if (problem) return setInputError(problem);
    setAdding(true);
    setInputError(null);
    try {
      const item = (await api("/api/watchlist", "POST", { mint })) as WatchItem;
      setItems((list) => [item, ...(list ?? []).filter((i) => i.mint !== item.mint)]);
      setInput("");
      // fill it in straight away, so a new row is not empty
      void refresh(item.mint);
      loadMarkets();
    } catch (err) {
      setInputError(err instanceof Error ? err.message : "That token could not be added.");
    } finally {
      setAdding(false);
    }
  }

  async function refresh(mint: string) {
    setBusy((b) => ({ ...b, [mint]: "refresh" }));
    setRowError((r) => without(r, mint));
    try {
      const item = (await api(`/api/watchlist/${encodeURIComponent(mint)}/refresh`, "POST")) as WatchItem;
      setItems((list) => (list ?? []).map((i) => (i.mint === mint ? item : i)));
    } catch (err) {
      setRowError((r) => ({ ...r, [mint]: err instanceof Error ? err.message : "The refresh failed." }));
    } finally {
      setBusy((b) => without(b, mint));
    }
  }

  async function remove(mint: string) {
    setBusy((b) => ({ ...b, [mint]: "remove" }));
    try {
      await api(`/api/watchlist/${encodeURIComponent(mint)}`, "DELETE");
      setItems((list) => (list ?? []).filter((i) => i.mint !== mint));
    } catch (err) {
      setRowError((r) => ({ ...r, [mint]: err instanceof Error ? err.message : "It could not be removed." }));
    } finally {
      setBusy((b) => without(b, mint));
    }
  }

  const full = (items?.length ?? 0) >= limit;

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={add} noValidate className="flex max-w-4xl flex-col gap-2">
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <label
            className={`flex h-[50px] flex-1 items-center gap-2.5 rounded-[11px] border bg-surface px-4 focus-within:shadow-[0_0_0_4px_var(--accent-dim)] ${
              inputError ? "border-[var(--risk-high)]" : "border-border focus-within:border-accent"
            }`}
          >
            <span className="font-mono text-[0.75rem] text-accent" aria-hidden>
              CA
            </span>
            <input
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setInputError(null);
              }}
              placeholder={full ? "Your watchlist is full" : "Paste a token contract address to watch…"}
              aria-label="Token contract address"
              disabled={full}
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent font-mono text-[0.875rem] text-text outline-none placeholder:text-faint disabled:cursor-not-allowed"
            />
          </label>
          <button
            type="submit"
            disabled={adding || full}
            className="h-[50px] rounded-[11px] bg-accent px-5 font-display text-[0.9rem] font-semibold text-[#0e0e0e] transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {adding ? "Adding…" : "Add to watchlist"}
          </button>
        </div>
        <p className={`text-[0.75rem] ${inputError ? "text-[var(--risk-high)]" : "text-faint"}`} role={inputError ? "alert" : undefined}>
          {inputError ??
            `${items?.length ?? 0} of ${limit} slots used on the ${tier} tier. Holding more SKPT unlocks more slots (20 / 50 / 150).`}
        </p>
      </form>

      {loadError && (
        <p role="alert" className="max-w-4xl rounded-[10px] border border-[rgba(239,68,68,.35)] bg-[rgba(239,68,68,.06)] p-3.5 text-[0.8125rem] text-muted">
          {loadError}
        </p>
      )}

      {items === null && !loadError && <p className="font-mono text-[0.75rem] text-faint">Loading your watchlist…</p>}

      {items?.length === 0 && (
        <div className="max-w-4xl rounded-[14px] border border-dashed border-border p-6 text-[0.875rem] text-muted">
          Nothing on your watchlist yet. Add a token above, or use <span className="text-text">Add to watchlist</span> on any Investigate report.
        </div>
      )}

      {items && items.length > 0 && (
        <ul className="grid gap-3 min-[1100px]:grid-cols-2">
          {items.map((i) => {
            const s = i.snapshot;
            const state = busy[i.mint];
            return (
              <li key={i.mint} className="rounded-[14px] border border-border bg-surface p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <TokenIcon src={markets[i.mint]?.icon ?? null} label={i.label ?? i.mint} />
                    <div className="min-w-0">
                      <Link href={`/app/investigate/${i.mint}`} className="font-display text-[1.125rem] font-semibold hover:text-accent">
                        {i.label ?? short(i.mint)}
                      </Link>
                      <CopyCa mint={i.mint} />
                    </div>
                  </div>
                  {s && <RiskBadge level={s.riskLevel} />}
                </div>

                {s ? (
                  <dl className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2 text-[0.8125rem] sm:grid-cols-3">
                    <PriceFact m={markets[i.mint]} />
                    <Fact k="Liquidity" v={liquidityText(s)} />
                    <Fact k="Top 10 wallets" v={s.top10Pct === null ? "—" : pct(s.top10Pct, 1)} />
                    <Fact k="Findings" v={String(s.findings)} />
                    <Fact k="Checked" v={i.refreshedAt ? ago(i.refreshedAt) : "—"} title={utc(i.refreshedAt)} />
                  </dl>
                ) : (
                  <p className="mt-3 text-[0.8125rem] text-faint">{state === "refresh" ? "Investigating… usually 5–20 seconds." : "Not checked yet. Refresh to read it from Solana."}</p>
                )}

                {rowError[i.mint] && (
                  <p role="alert" className="mt-2 text-[0.8125rem] text-[var(--risk-high)]">
                    {rowError[i.mint]}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void refresh(i.mint)}
                    disabled={!!state}
                    className="rounded-[8px] border border-border-strong px-3 py-1.5 text-[0.8125rem] font-semibold transition-colors hover:border-muted disabled:opacity-50"
                  >
                    {state === "refresh" ? "Refreshing…" : "Refresh research"}
                  </button>
                  <Link
                    href={`/app/investigate/${i.mint}`}
                    className="rounded-[8px] border border-border px-3 py-1.5 text-[0.8125rem] text-muted transition-colors hover:border-muted hover:text-text"
                  >
                    Full report
                  </Link>
                  <button
                    type="button"
                    onClick={() => void remove(i.mint)}
                    disabled={!!state}
                    className="ml-auto rounded-[8px] px-3 py-1.5 text-[0.8125rem] text-faint transition-colors hover:text-[var(--risk-high)] disabled:opacity-50"
                  >
                    {state === "remove" ? "Removing…" : "Remove"}
                  </button>
                </div>
                <p className="mt-2 text-[0.6875rem] text-faint" title={utc(i.addedAt)}>
                  Added {ago(i.addedAt)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Pool liquidity ("≥" when it is a minimum), the pump.fun curve reserve, or "not reported" (never "$0"). */
function liquidityText(s: NonNullable<WatchItem["snapshot"]>): string {
  if (s.curve) return `${num(s.curve.amount, 2)} ${s.curve.symbol} in curve`;
  if (s.liquidityUsd === null) return "—";
  if (s.liquidityUsd === 0) return "not reported";
  return `${s.liquidityPartial ? "≥ " : ""}${usd(s.liquidityUsd)}`;
}

/** Token logo, or its initials when there is none (or it fails to load). */
function TokenIcon({ src, label }: { src: string | null; label: string }) {
  const [broken, setBroken] = useState(false);
  const initials = label.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2).toUpperCase() || "?";
  if (src && !broken)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote logo from DexScreener's CDN, any host
      <img
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="size-11 shrink-0 rounded-[12px] border border-border-strong object-cover"
      />
    );
  return (
    <span
      aria-hidden
      className="flex size-11 shrink-0 items-center justify-center rounded-[12px] border border-border-strong bg-[linear-gradient(135deg,#2a2a30,#1a1a1e)] font-display text-[1rem] font-bold text-muted"
    >
      {initials}
    </span>
  );
}

/** The contract address with a copy button. */
function CopyCa({ mint }: { mint: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(mint).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        });
      }}
      title={`Copy contract address ${mint}`}
      aria-label="Copy contract address"
      className="group mt-0.5 flex max-w-full items-center gap-1.5 text-left font-mono text-[0.75rem] text-faint transition-colors hover:text-text"
    >
      <span>
        {mint.slice(0, 6)}…{mint.slice(-6)}
      </span>
      <span className={`shrink-0 rounded border px-1.5 py-px text-[0.625rem] ${copied ? "border-[rgba(34,197,94,.4)] text-[var(--risk-low)]" : "border-border group-hover:border-border-strong"}`}>
        {copied ? "Copied" : "Copy"}
      </span>
    </button>
  );
}

/** Live price and its change over the last 24 hours (green up, red down). */
function PriceFact({ m }: { m: WatchMarket | undefined }) {
  const c = m?.change24h ?? null;
  const tone = c === null ? "text-faint" : c > 0 ? "text-[var(--risk-low)]" : c < 0 ? "text-[var(--risk-high)]" : "text-muted";
  const price = m?.priceUsd ?? null;
  return (
    <div title="Live from DexScreener: price and change over the last 24 hours">
      <dt className="font-mono text-[0.625rem] uppercase tracking-[0.1em] text-faint">Price · 24h</dt>
      <dd className="mt-0.5 whitespace-nowrap font-mono text-text">
        {price === null ? "—" : usd(price)}
        {c !== null && (
          <span className={`ml-2 text-[0.75rem] ${tone}`}>
            {c > 0 ? "▲" : c < 0 ? "▼" : ""} {Math.abs(c).toFixed(1)}%
          </span>
        )}
      </dd>
    </div>
  );
}

function without<T>(o: Record<string, T>, key: string): Record<string, T> {
  const next = { ...o };
  delete next[key];
  return next;
}

function Fact({ k, v, title }: { k: string; v: string; title?: string }) {
  return (
    <div title={title}>
      <dt className="font-mono text-[0.625rem] uppercase tracking-[0.1em] text-faint">{k}</dt>
      <dd className="mt-0.5 font-mono text-text">{v}</dd>
    </div>
  );
}
