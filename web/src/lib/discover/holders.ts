/**
 * Holder count via Helius DAS `getTokenAccounts`.
 *
 * A standard RPC cannot count holders (getTokenLargestAccounts stops at 20,
 * getProgramAccounts is too heavy), so this needs a Helius RPC URL.
 *
 * Cost: 10 Helius credits per page of 1,000 token accounts (DAS pricing,
 * helius.dev/docs/billing/credits). We stop after MAX_PAGES, so one count
 * costs at most 10 × MAX_PAGES credits and larger tokens are reported as
 * "at least N". Counts are cached (see feed.ts), so a refresh only pays for
 * tokens whose count expired.
 *
 * Zero-balance accounts are excluded by Helius by default. Pools, vaults and
 * bonding curves are holders too and are included in the count.
 */
import { rpcUrl } from "../investigate/rpc";
import type { HolderCount } from "./types";

export const HOLDER_PAGE_SIZE = 1_000;
export const MAX_PAGES = 3;
export const CREDITS_PER_PAGE = 10;

export function heliusAvailable(): boolean {
  return /helius-rpc\.com/i.test(rpcUrl());
}

type Page = { token_accounts: { owner: string; amount: number | string }[] };

async function page(mint: string, n: number): Promise<Page> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 700 * attempt));
    const res = await fetch(rpcUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenAccounts", params: { mint, limit: HOLDER_PAGE_SIZE, page: n } }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    }).catch(() => null);
    if (!res || res.status === 429) continue;
    const body = (await res.json().catch(() => null)) as { result?: Page; error?: { message: string } } | null;
    if (body?.error) throw new Error(`Helius getTokenAccounts: ${body.error.message}`);
    if (body?.result) return body.result;
  }
  throw new Error("Helius getTokenAccounts did not answer. Try again shortly.");
}

/** Counts holders and reports how many credits it spent. */
export async function countHolders(mint: string, maxPages = MAX_PAGES): Promise<{ result: HolderCount; credits: number }> {
  if (!heliusAvailable()) throw new Error("Holder count needs a Helius RPC (SOLANA_RPC_URL). A standard RPC only returns the 20 largest accounts.");

  const owners = new Set<string>();
  let credits = 0;
  let full = false;
  for (let n = 1; n <= maxPages; n++) {
    const p = await page(mint, n);
    credits += CREDITS_PER_PAGE;
    for (const a of p.token_accounts) if (Number(a.amount) > 0) owners.add(a.owner);
    full = p.token_accounts.length === HOLDER_PAGE_SIZE;
    if (!full) break;
  }

  return {
    result: { count: owners.size, lowerBound: full, source: "helius-das-getTokenAccounts", countedAt: new Date().toISOString() },
    credits,
  };
}
