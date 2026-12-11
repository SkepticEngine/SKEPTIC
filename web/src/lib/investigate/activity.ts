/**
 * Recent on-chain activity: the newest transactions that reference the mint account.
 * One getSignaturesForAddress call. Swaps on some DEXes do not reference the mint
 * account, so this is a lower bound on activity, not a full trade count.
 */
import { rpc } from "./rpc";
import type { OnChainActivity } from "./types";

export const ACTIVITY_SAMPLE = 1000;

type Sig = { signature: string; blockTime: number | null; err: unknown };

export async function fetchOnChainActivity(mint: string): Promise<OnChainActivity> {
  const sigs = await rpc<Sig[]>("getSignaturesForAddress", [mint, { limit: ACTIVITY_SAMPLE }]);
  const now = Date.now() / 1000;
  const times = sigs.map((s) => s.blockTime).filter((t): t is number => typeof t === "number");
  const newest = sigs[0];
  const span = times.length >= 2 ? (Math.max(...times) - Math.min(...times)) / 3600 : null;

  return {
    sampled: sigs.length,
    capped: sigs.length === ACTIVITY_SAMPLE,
    latestAt: newest?.blockTime ? new Date(newest.blockTime * 1000).toISOString() : null,
    latestSignature: newest?.signature ?? null,
    inLastHour: times.filter((t) => now - t <= 3600).length,
    inLast24h: times.filter((t) => now - t <= 86_400).length,
    failed: sigs.filter((s) => s.err !== null).length,
    sampleSpanHours: span === null ? null : Math.round(span * 10) / 10,
  };
}
