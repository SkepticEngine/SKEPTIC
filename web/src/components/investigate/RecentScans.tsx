"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { EVM_CHAINS, parseRef, reportPath } from "@/lib/chains";
import type { PublicScan } from "@/lib/investigate/public-scans";
import type { RiskLevel } from "@/lib/investigate/types";
import { ago } from "./format";
import { useApi } from "./useApi";

const LEVEL: Record<RiskLevel, { label: string; color: string }> = {
  LOW: { label: "LOW", color: "var(--risk-low)" },
  MODERATE: { label: "MODERATE", color: "var(--risk-moderate)" },
  ELEVATED: { label: "ELEVATED", color: "var(--risk-elevated)" },
  HIGH: { label: "HIGH", color: "var(--risk-high)" },
};

/** "So11…1112", or "0x8335…2913 · Base" for an EVM token (stored as "base:0x…"). */
const short = (ref: string) => {
  const r = parseRef(ref);
  if (r && r.chain !== "solana") return `${r.address.slice(0, 6)}…${r.address.slice(-4)} · ${EVM_CHAINS[r.chain].name}`;
  return `${ref.slice(0, 4)}…${ref.slice(-4)}`;
};

function Logo({ scan }: { scan: PublicScan }) {
  const [broken, setBroken] = useState(false);
  const initials = (scan.symbol || scan.name || "?").replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2).toUpperCase() || "?";
  if (scan.image && !broken)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote logo from DexScreener's CDN, any host
      <img
        src={scan.image}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="size-10 shrink-0 rounded-[10px] border border-border-strong object-cover"
      />
    );
  return (
    <span
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-border-strong bg-[linear-gradient(135deg,#2a2a30,#1a1a1e)] font-display text-[0.95rem] font-bold text-muted"
    >
      {initials}
    </span>
  );
}

/** Most cards fetched; the list shows as many of them as fit on the screen. */
const MAX = 48;
/** Phones scroll anyway: a short list keeps the page light. */
const PHONE = 6;
/** Space kept under the list for the disclaimer line below it. */
const FOOTER = 72;

/**
 * How many cards fill the screen from the list's top to the bottom of the window, in
 * whole rows of the current grid. Recomputed when the window is resized.
 */
function useFitCount(list: React.RefObject<HTMLUListElement | null>, ready: boolean): number {
  const [count, setCount] = useState(8);
  useEffect(() => {
    const el = list.current;
    if (!ready || !el) return;
    const measure = () => {
      if (window.innerWidth < 640) return setCount(PHONE);
      const style = getComputedStyle(el);
      const cols = style.gridTemplateColumns.split(" ").filter(Boolean).length || 1;
      const gap = parseFloat(style.rowGap) || 12;
      const card = el.firstElementChild?.getBoundingClientRect().height || 92;
      const room = window.innerHeight - el.getBoundingClientRect().top - FOOTER;
      const rows = Math.max(2, Math.floor((room + gap) / (card + gap)));
      setCount(Math.min(MAX, rows * cols));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [list, ready]);
  return count;
}

/**
 * Tokens recently investigated by free users, anonymous (token and result only). Each card
 * opens that token in Investigate; the result shown is the one recorded at scan time.
 * The list fills the screen: as many whole rows as fit, up to 48 cards.
 */
export function RecentScans() {
  const recent = useApi<{ items: PublicScan[]; tokens?: number }>(`/api/investigate/recent?limit=${MAX}`);
  const all = recent.phase === "ok" ? recent.data.items : [];
  const tokens = recent.phase === "ok" ? (recent.data.tokens ?? 0) : 0;
  const list = useRef<HTMLUListElement>(null);
  const fit = useFitCount(list, all.length > 0);
  const items = all.slice(0, fit);

  if (recent.phase === "error") return null;

  return (
    <section data-boot style={{ "--boot-delay": "820ms" } as React.CSSProperties} className="mt-7">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-display text-[1.05rem] font-semibold">
          Recently investigated by free users
          {tokens > 0 && (
            <span className="font-mono text-[0.75rem] font-normal text-accent">
              {tokens.toLocaleString("en-US")} {tokens === 1 ? "token" : "tokens"} investigated so far
            </span>
          )}
        </h2>
        <p className="font-mono text-[0.6875rem] text-faint">Anonymous: token and result only, as recorded at scan time</p>
      </div>

      {recent.phase === "loading" ? (
        <div className="grid gap-3 min-[640px]:grid-cols-2 min-[1100px]:grid-cols-4" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-[92px] animate-pulse rounded-[12px] border border-border bg-surface" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-[12px] border border-dashed border-border px-4 py-5 text-[0.8125rem] text-muted">
          No public scans yet. Paste a token above: free scans appear here for everyone.
        </p>
      ) : (
        <ul ref={list} className="grid gap-3 min-[640px]:grid-cols-2 min-[1100px]:grid-cols-4">
          {items.map((s) => {
            const lv = LEVEL[s.level];
            return (
              <li key={s.mint}>
                <Link
                  href={reportPath(s.mint)}
                  className="group flex h-full items-center gap-3 rounded-[12px] border border-border bg-surface px-3.5 py-3 transition-colors hover:border-border-strong"
                >
                  <Logo scan={s} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <b className="truncate font-display text-[0.95rem]">{s.symbol ? `$${s.symbol}` : short(s.mint)}</b>
                      <span className="ml-auto shrink-0 font-mono text-[0.625rem] text-faint">{ago(s.scannedAt)}</span>
                    </span>
                    <span className="flex items-center gap-2 text-[0.75rem] text-muted">
                      <span className="min-w-0 truncate">{s.name ?? short(s.mint)}</span>
                      {s.scanners > 0 && (
                        <span
                          className="ml-auto shrink-0 font-mono text-[0.625rem] text-faint"
                          title="Different users who have scanned this token (wallets, or IP addresses when not signed in)"
                        >
                          {s.scanners} {s.scanners === 1 ? "user" : "users"}
                        </span>
                      )}
                    </span>
                    <span className="mt-1 flex items-center gap-2 font-mono text-[0.6875rem]" style={{ color: lv.color }}>
                      <i aria-hidden className="size-1.5 rounded-full" style={{ background: lv.color }} />
                      {lv.label} · {s.score}/100
                      <span className="ml-auto text-faint transition-colors group-hover:text-accent">→</span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
