"use client";

import { createContext, use, useCallback, useEffect, useState } from "react";
import { discounted, SERVICES, type ServiceId, type Tier, type TierId } from "@/lib/access/config";
import { useAuth } from "@/components/app/AuthProvider";

export type AllowanceView = { used: number; limit: number; remaining: number; resetsAt: string; period: string };

export type AccessData = {
  signedIn: boolean;
  wallet: string | null;
  tier: Tier;
  next: Tier | null;
  balance: { amount: number; accounts: number; checkedAt: string } | null;
  skpt: { mint: string | null; cluster: "mainnet" | "devnet"; temporary: boolean };
  note: string | null;
  usage: { scans: AllowanceView; utilityChecks: AllowanceView };
  credits: { balance: number; reserved: number } | null;
  payments: { enabled: boolean; cluster: "mainnet" | "devnet"; reason: string | null };
  /** Features switched off right now (id → reason or null). */
  disabled: Record<string, string | null>;
};

type Ctx = {
  data: AccessData | null;
  error: string | null;
  /** Reloads tier, allowance and credits (`skpt` also re-reads the on-chain SKPT balance). */
  reload: (opts?: { skpt?: boolean }) => Promise<void>;
};

const AccessContext = createContext<Ctx | null>(null);

export function useAccess(): Ctx {
  const ctx = use(AccessContext);
  if (!ctx) throw new Error("useAccess must be used inside <AccessProvider>");
  return ctx;
}

/** Membership tier, allowance and credit balance for the app shell; reloads on sign-in/out. */
export function AccessProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const [data, setData] = useState<AccessData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async (opts: { skpt?: boolean } = {}) => {
    try {
      const res = await fetch(`/api/membership${opts.skpt ? "?refresh=1" : ""}`, { cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message ?? "Membership could not be read.");
      setData(body as AccessData);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Membership could not be read.");
    }
  }, []);

  const address = session?.address ?? null;
  useEffect(() => {
    let alive = true;
    fetch("/api/membership", { cache: "no-store" })
      .then((r) => r.json())
      .then((b) => alive && setData(b as AccessData))
      .catch(() => alive && setError("Membership could not be read."));
    return () => {
      alive = false;
    };
  }, [address]);

  return <AccessContext value={{ data, error, reload }}>{children}</AccessContext>;
}

/** What a service costs this caller (tier discount applied). */
export function quote(service: ServiceId, tier: Pick<Tier, "discountPct"> | null | undefined) {
  const list = SERVICES[service].sc;
  const pct = tier?.discountPct ?? 0;
  return { list, pct, price: discounted(list, pct) };
}

export const TIER_COLOR: Record<TierId, string> = {
  FREE: "text-muted",
  SCOUT: "text-[#60a5fa]",
  ANALYST: "text-[#a78bfa]",
  INVESTIGATOR: "text-accent",
};

/** Is this paid service switched off? (all paid research, or this one in particular) */
export function serviceOff(service: ServiceId, disabled: Record<string, string | null> | undefined): boolean {
  if (!disabled) return false;
  const own: Partial<Record<ServiceId, string[]>> = {
    live_test: ["live_test", "verify"],
    combined_report: ["combined", "investigate"],
    utility_review: ["verify"],
    advanced_investigation: ["investigate"],
    detailed_dev_dna: ["dev_dna"],
    expanded_holders: ["shadow_holders"],
  };
  return "paid" in disabled || (own[service] ?? []).some((f) => f in disabled);
}

/** A fresh idempotency key for one paid click. */
export function newRequestKey(): string {
  return `req-${crypto.randomUUID()}`;
}
