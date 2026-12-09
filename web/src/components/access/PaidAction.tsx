"use client";

import { MEMBERSHIP_LINKS, PAID_ACTIONS, SERVICES, type ServiceId } from "@/lib/access/config";
import Link from "next/link";
import { useState } from "react";
import { newRequestKey, quote, serviceOff, useAccess } from "./AccessProvider";

/**
 * A paid action: the price (with the holder discount) is shown before anything runs,
 * and nothing is charged until the user confirms. Confirming hands a fresh request key
 * to `onConfirm`; the server reserves the credits, runs, then charges or releases.
 */
export function PaidAction({
  service,
  label,
  onConfirm,
  busy = false,
  compact = false,
  align = "left",
}: {
  service: ServiceId;
  label?: string;
  onConfirm: (requestKey: string) => void;
  busy?: boolean;
  compact?: boolean;
  /** Which edge of the button the confirm box lines up with. */
  align?: "left" | "right";
}) {
  const { data } = useAccess();
  const [open, setOpen] = useState(false);
  const q = quote(service, data?.tier);
  const s = SERVICES[service];
  const balance = data?.credits?.balance ?? 0;
  const enough = balance >= q.price;
  const off = serviceOff(service, data?.disabled);

  if (!PAID_ACTIONS) return null;
  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={busy || off}
        title={off ? "Temporarily unavailable" : undefined}
        aria-expanded={open}
        className={`inline-flex items-center gap-2 rounded-[8px] border border-accent/40 font-semibold text-text transition-colors hover:border-accent hover:bg-accent-dim disabled:opacity-50 ${
          compact ? "px-2.5 py-1 text-[0.75rem]" : "px-3 py-1.5 text-[0.8125rem]"
        }`}
      >
        {busy ? "Running…" : (label ?? s.name)}
        <span className="font-mono text-[0.6875rem] text-accent">{off ? "unavailable" : `${q.price} SC`}</span>
      </button>

      {open && !busy && (
        <div
          role="dialog"
          aria-label={`${s.name}: confirm cost`}
          className={`absolute ${align === "right" ? "right-0" : "left-0"} z-30 mt-2 w-[300px] max-w-[calc(100vw-2rem)] rounded-[12px] border border-border-strong bg-[#121212] p-4 text-left shadow-2xl`}
        >
          <p className="font-display text-[0.95rem] font-semibold">{s.name}</p>
          <p className="mt-1 text-[0.75rem] leading-relaxed text-muted">{s.what}</p>
          <dl className="mt-3 space-y-1 font-mono text-[0.75rem]">
            <div className="flex justify-between">
              <dt className="text-faint">Price</dt>
              <dd>
                {q.pct ? (
                  <>
                    <s className="text-faint">{q.list}</s> {q.price} SC <span className="text-faint">(−{q.pct}% {data?.tier.id})</span>
                  </>
                ) : (
                  `${q.price} SC`
                )}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-faint">Your balance</dt>
              <dd className={enough ? "" : "text-[var(--risk-high)]"}>{data?.signedIn ? `${balance} SC` : "—"}</dd>
            </div>
          </dl>
          <p className="mt-2 text-[0.6875rem] leading-relaxed text-faint">
            Credits are held while it runs and charged only when a result is delivered. If it fails they are released.
          </p>
          <div className="mt-3 flex items-center justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="px-2 py-1 text-[0.75rem] text-muted hover:text-text">
              Cancel
            </button>
            {!data?.signedIn ? (
              <span className="text-[0.75rem] text-muted">Sign in with your wallet first.</span>
            ) : enough ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onConfirm(newRequestKey());
                }}
                className="rounded-[8px] bg-accent px-3 py-1.5 text-[0.8125rem] font-semibold text-white hover:opacity-90"
              >
                Run for {q.price} SC
              </button>
            ) : (
              MEMBERSHIP_LINKS ? (
                <Link href="/app/membership#buy" className="rounded-[8px] bg-accent px-3 py-1.5 text-[0.8125rem] font-semibold text-white hover:opacity-90">
                  Buy credits
                </Link>
              ) : (
                <span className="rounded-[8px] border border-border px-3 py-1.5 text-[0.8125rem] text-faint">Not enough credits</span>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
