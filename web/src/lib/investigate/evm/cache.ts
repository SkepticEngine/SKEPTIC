/**
 * Short-lived cache for EVM reports, like the Solana one (../cache.ts): the same token again
 * within 90 seconds returns the report just built, and requests that arrive while one is
 * running share it. Keyed by token ref ("base:0x…"). In memory, per server instance.
 */
import { evmRef, type EvmChainId } from "../../chains";
import { investigateEvm } from "./index";
import type { EvmReport } from "./types";

const TTL_MS = 90_000;
const MAX = 300;

type Entry = { at: number; summary: boolean; report: EvmReport };
const done = new Map<string, Entry>();
const running = new Map<string, Promise<EvmReport>>();

export async function investigateEvmCached(
  chain: EvmChainId,
  address: string,
  opts: { summary: boolean; maxAgeMs?: number },
): Promise<{ report: EvmReport; fresh: boolean }> {
  const ref = evmRef(chain, address);
  const hit = done.get(ref);
  const maxAge = hit?.report.classification.complete ? (opts.maxAgeMs ?? TTL_MS) : TTL_MS;
  if (hit && Date.now() - hit.at < maxAge && (hit.summary || !opts.summary)) return { report: hit.report, fresh: false };

  const key = `${ref}:${opts.summary ? 1 : 0}`;
  const inflight = running.get(key);
  if (inflight) return { report: await inflight, fresh: false };

  const p = investigateEvm(chain, address, { summary: opts.summary });
  running.set(key, p);
  try {
    const report = await p;
    if (done.size >= MAX) done.delete(done.keys().next().value as string);
    done.set(ref, { at: Date.now(), summary: opts.summary, report });
    return { report, fresh: true };
  } finally {
    running.delete(key);
  }
}
