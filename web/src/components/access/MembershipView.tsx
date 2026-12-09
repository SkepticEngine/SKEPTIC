"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import { useCallback, useEffect, useState } from "react";
import { ago, utc } from "@/components/investigate/format";
import { PACKAGES, SERVICES, TIERS, discounted, type ServiceId } from "@/lib/access/config";
import { TIER_COLOR, useAccess } from "./AccessProvider";

type HistoryItem = { id: number; type: string; amount: number; balanceAfter: number; description: string; createdAt: string };
type PaymentView = {
  id: string;
  packageId: string;
  credits: number;
  usd: number;
  usdc: string;
  status: "pending" | "confirmed" | "expired" | "failed";
  cluster: string;
  txSignature: string | null;
  createdAt: string;
  confirmedAt: string | null;
};
type Credits = { balance: number; reserved: number; transactions: HistoryItem[]; payments: PaymentView[] };

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.message ?? `Request failed (${res.status}).`), { code: data?.error as string | undefined });
  return data;
}

const explorer = (sig: string, cluster: string) => `https://solscan.io/tx/${sig}${cluster === "devnet" ? "?cluster=devnet" : ""}`;

export function MembershipView() {
  const { data, reload } = useAccess();
  const { publicKey, signTransaction } = useWallet();
  const [credits, setCredits] = useState<Credits | null>(null);
  const [rechecking, setRechecking] = useState(false);
  const [buying, setBuying] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string; paymentId?: string } | null>(null);

  const loadCredits = useCallback(async () => {
    const res = await fetch("/api/credits", { cache: "no-store" });
    if (res.ok) setCredits((await res.json()) as Credits);
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/credits", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => alive && b && setCredits(b as Credits));
    return () => {
      alive = false;
    };
  }, []);

  async function recheck() {
    setRechecking(true);
    await reload({ skpt: true });
    setRechecking(false);
  }

  async function buy(packageId: string) {
    setMessage(null);
    if (!publicKey || !signTransaction) return setMessage({ tone: "error", text: "Connect the wallet you signed in with. It must be able to sign transactions." });
    if (data?.wallet && publicKey.toBase58() !== data.wallet)
      return setMessage({ tone: "error", text: "The connected wallet is not the one you signed in with. Switch back to it to pay." });
    setBuying(packageId);
    let paymentId: string | undefined;
    try {
      setStep("Preparing the order…");
      const created = (await post("/api/credits/payments", { packageId })) as { payment: PaymentView; transaction: string };
      paymentId = created.payment.id;
      setStep("Approve the USDC transfer in your wallet…");
      const signed = await signTransaction(Transaction.from(fromBase64(created.transaction)));
      setStep("Sending and confirming on Solana… (usually 5–20 seconds)");
      const done = (await post(`/api/credits/payments/${paymentId}`, { transaction: toBase64(signed.serialize()) })) as { payment: PaymentView };
      setMessage({ tone: "ok", text: `${fmt(done.payment.credits)} SC added. Thank you.` });
    } catch (e) {
      const err = e as Error & { code?: string };
      const declined = /reject|denied|cancel/i.test(err.message);
      setMessage({
        tone: "error",
        text: declined ? "The transfer was declined in the wallet. Nothing was paid." : err.message,
        paymentId: !declined && paymentId && err.code !== "insufficient_usdc" ? paymentId : undefined,
      });
    } finally {
      setBuying(null);
      setStep(null);
      await Promise.all([reload(), loadCredits()]);
    }
  }

  async function checkPayment(id: string) {
    setMessage(null);
    try {
      const done = (await post(`/api/credits/payments/${id}`, {})) as { payment: PaymentView };
      setMessage({ tone: "ok", text: `Payment found: ${fmt(done.payment.credits)} SC added.` });
    } catch (e) {
      setMessage({ tone: "error", text: (e as Error).message, paymentId: id });
    }
    await Promise.all([reload(), loadCredits()]);
  }

  if (!data) return <p className="font-mono text-[0.75rem] text-faint">Loading your membership…</p>;
  const t = data.tier;
  const progress = data.next && data.balance ? Math.min(100, (data.balance.amount / data.next.minSkpt) * 100) : t.id === "INVESTIGATOR" ? 100 : 0;

  return (
    <div className="flex flex-col gap-6">
      {/* tier */}
      <section className="rounded-[14px] border border-border bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint">Your tier</p>
            <p className={`mt-1 font-display text-3xl font-semibold tracking-[0.04em] ${TIER_COLOR[t.id]}`}>{t.id}</p>
            <p className="mt-1 font-mono text-[0.8125rem] text-muted">
              {data.balance ? `${fmt(data.balance.amount)} SKPT held` : "SKPT balance not read"}
              {data.balance && <span className="text-faint"> · checked {ago(data.balance.checkedAt)}</span>}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void recheck()}
            disabled={rechecking || !data.skpt.mint}
            className="rounded-[8px] border border-border-strong px-3 py-1.5 text-[0.8125rem] font-semibold transition-colors hover:border-muted disabled:opacity-50"
          >
            {rechecking ? "Reading…" : "Re-check SKPT balance"}
          </button>
        </div>

        {data.next && (
          <div className="mt-5">
            <div className="flex justify-between font-mono text-[0.6875rem] text-faint">
              <span>{t.id}</span>
              <span>
                {data.next.id} at {fmt(data.next.minSkpt)} SKPT
                {data.balance ? ` · ${fmt(Math.max(0, data.next.minSkpt - data.balance.amount))} to go` : ""}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-accent" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        {(data.note || data.skpt.temporary) && (
          <p className="mt-4 rounded-[10px] border border-dashed border-border p-3 text-[0.75rem] leading-relaxed text-muted">
            {data.note ?? ""}
            {data.skpt.temporary && data.skpt.mint && (
              <>
                {data.note ? " " : ""}SKPT is not launched yet: tiers read a <span className="text-text">temporary test token</span> on Solana{" "}
                {data.skpt.cluster} (<span className="break-all font-mono">{data.skpt.mint}</span>). It switches to the real SKPT contract at launch.
              </>
            )}
          </p>
        )}
        <p className="mt-3 text-[0.75rem] text-faint">Membership is read from the SKPT in your wallet. Holdings are never moved or spent.</p>
      </section>

      {/* allowance */}
      <section className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["Basic scans today", data.usage.scans, "Investigate, watchlist refresh. The same token again the same day is free."],
            ["Utility checks this month", data.usage.utilityChecks, "Lightweight Proof of Utility checks (website, GitHub, on-chain)."],
          ] as const
        ).map(([k, a, hint]) => (
          <div key={k} className="rounded-[14px] border border-border bg-surface p-4">
            <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint">{k}</p>
            <p className="mt-1 font-mono text-2xl">
              {a.used}
              <span className="text-[1rem] text-faint"> / {a.limit}</span>
            </p>
            <p className="mt-1 text-[0.75rem] text-muted">{hint}</p>
            <p className="mt-1 font-mono text-[0.6875rem] text-faint" title={utc(a.resetsAt)}>
              Resets {new Date(a.resetsAt).toISOString().slice(0, 16).replace("T", " ")} UTC
            </p>
          </div>
        ))}
      </section>

      {/* credits */}
      <section id="buy" className="scroll-mt-24 rounded-[14px] border border-border bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint">Intelligence Credits</p>
            <p className="mt-1 font-mono text-3xl">
              {fmt(data.credits?.balance ?? 0)} <span className="text-[1rem] text-faint">SC</span>
            </p>
            {!!data.credits?.reserved && <p className="font-mono text-[0.6875rem] text-faint">{data.credits.reserved} SC held by a running operation</p>}
          </div>
          <p className="max-w-sm text-[0.75rem] text-muted">Credits are internal usage units, not a tradable token. Paid in USDC on Solana.</p>
        </div>

        {!data.payments.enabled ? (
          <p className="mt-4 rounded-[10px] border border-dashed border-border p-3 text-[0.8125rem] text-muted">{data.payments.reason}</p>
        ) : (
          data.payments.cluster === "devnet" && (
            <p className="mt-4 rounded-[10px] border border-[rgba(96,165,250,.35)] bg-[rgba(96,165,250,.06)] p-3 text-[0.75rem] text-muted">
              Test mode: payments use <span className="text-text">test USDC on Solana devnet</span>. No real money moves. Your wallet needs a little
              devnet SOL for the fee.
            </p>
          )
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          {PACKAGES.map((p) => (
            <div key={p.id} className="flex flex-col rounded-[12px] border border-border p-3.5 sm:p-4">
              <p className="font-display font-semibold">{p.name}</p>
              <p className="mt-2 font-mono text-xl">{fmt(p.credits)} SC</p>
              <p className="mb-4 font-mono text-[0.75rem] text-faint">
                ${p.usd} USDC{p.credits > p.usd * 100 ? ` · +${Math.round((p.credits / (p.usd * 100) - 1) * 100)}% bonus` : ""}
              </p>
              <button
                type="button"
                onClick={() => void buy(p.id)}
                disabled={!data.payments.enabled || !!buying}
                className="mt-auto whitespace-nowrap rounded-[8px] bg-accent px-2 py-2 text-[0.8125rem] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {buying === p.id ? "Working…" : `Buy · ${p.usd} USDC`}
              </button>
            </div>
          ))}
        </div>

        {step && (
          <p className="mt-3 font-mono text-[0.75rem] text-accent" aria-live="polite">
            {step}
          </p>
        )}
        {message && (
          <div
            role={message.tone === "error" ? "alert" : "status"}
            className={`mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border p-3 text-[0.8125rem] ${
              message.tone === "ok" ? "border-[rgba(34,197,94,.35)] text-[var(--risk-low)]" : "border-[rgba(239,68,68,.35)] text-muted"
            }`}
          >
            <span>{message.text}</span>
            {message.paymentId && (
              <button type="button" onClick={() => void checkPayment(message.paymentId!)} className="text-[0.75rem] font-semibold text-accent hover:underline">
                Check payment
              </button>
            )}
          </div>
        )}
      </section>

      {/* prices */}
      <section className="rounded-[14px] border border-border bg-surface p-5 sm:p-6">
        <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint">Prices for your tier</p>
        <ul className="mt-3 divide-y divide-border">
          <li className="flex justify-between gap-4 py-2.5 text-[0.875rem]">
            <span>Basic Investigation</span>
            <span className="font-mono text-muted">Free · {t.scansPerDay}/day</span>
          </li>
          {(Object.keys(SERVICES) as ServiceId[]).map((id) => {
            const s = SERVICES[id];
            const price = discounted(s.sc, t.discountPct);
            return (
              <li key={id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5 text-[0.875rem]">
                <span title={s.what}>{s.name}</span>
                <span className="font-mono">
                  {t.discountPct ? <s className="mr-1.5 text-faint">{s.sc}</s> : null}
                  {price} SC
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[0.6875rem] text-faint">Prices are proposals and will be checked against real operating costs.</p>
      </section>

      {/* history */}
      <section className="rounded-[14px] border border-border bg-surface p-5 sm:p-6">
        <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint">Billing history</p>
        {!credits ? (
          <p className="mt-3 text-[0.8125rem] text-faint">Loading…</p>
        ) : credits.transactions.length === 0 ? (
          <p className="mt-3 text-[0.8125rem] text-muted">No credit transactions yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {credits.transactions.map((h) => (
              <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 text-[0.8125rem]">
                <span className="min-w-0 flex-1 break-words">{h.description}</span>
                <span className={`font-mono ${h.amount > 0 ? "text-[var(--risk-low)]" : "text-text"}`}>
                  {h.amount > 0 ? "+" : ""}
                  {h.amount} SC
                </span>
                <span className="w-full font-mono text-[0.6875rem] text-faint sm:w-auto" title={utc(h.createdAt)}>
                  {ago(h.createdAt)} · balance {h.balanceAfter}
                </span>
              </li>
            ))}
          </ul>
        )}

        {credits && credits.payments.length > 0 && (
          <>
            <p className="mt-6 font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint">USDC orders</p>
            <ul className="mt-2 divide-y divide-border">
              {credits.payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-[0.8125rem]">
                  <span>
                    {PACKAGES.find((k) => k.id === p.packageId)?.name ?? p.packageId} · {p.usdc} USDC{p.cluster === "devnet" ? " (devnet)" : ""}
                  </span>
                  <span
                    className={`font-mono text-[0.6875rem] uppercase tracking-[0.08em] ${
                      p.status === "confirmed" ? "text-[var(--risk-low)]" : p.status === "pending" ? "text-accent" : "text-faint"
                    }`}
                  >
                    {p.status}
                  </span>
                  <span className="flex items-center gap-3 font-mono text-[0.6875rem] text-faint">
                    {ago(p.createdAt)}
                    {p.txSignature ? (
                      <a href={explorer(p.txSignature, p.cluster)} target="_blank" rel="noopener noreferrer" className="hover:text-text hover:underline">
                        tx ↗
                      </a>
                    ) : (
                      p.status !== "confirmed" && (
                        <button type="button" onClick={() => void checkPayment(p.id)} className="text-accent hover:underline">
                          check
                        </button>
                      )
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* all tiers */}
      <section>
        <p className="mb-3 font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint">All tiers</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {TIERS.map((x) => (
            <div key={x.id} className={`rounded-[14px] border p-4 ${x.id === t.id ? "border-accent/50 bg-accent-dim" : "border-border bg-surface"}`}>
              <p className={`font-display font-semibold tracking-[0.06em] ${TIER_COLOR[x.id]}`}>
                {x.id} {x.id === t.id && <span className="ml-1 font-mono text-[0.625rem] text-accent">YOU</span>}
              </p>
              <p className="font-mono text-[0.75rem] text-faint">
                {fmt(x.minSkpt)} SKPT{x.supplyShare ? ` · ${x.supplyShare}` : ""}
              </p>
              <dl className="mt-3 space-y-1.5 text-[0.8125rem]">
                {(
                  [
                    ["Basic scans", `${x.scansPerDay}/day`],
                    ["Utility checks", `${x.utilityChecksPerMonth}/month`],
                    ["Watchlist", String(x.watchlist)],
                    ["Case Files", String(x.caseFiles)],
                    ["Credit discount", `${x.discountPct}%`],
                    ["DEV DNA depth", `${x.expanded.devDnaPages * 100} tx`],
                    ["Shadow Holders", `${x.expanded.shadowWallets} wallets`],
                    ["Discover feed", `${x.expanded.discoverTokens} tokens`],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-muted">{k}</dt>
                    <dd className="font-mono">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
