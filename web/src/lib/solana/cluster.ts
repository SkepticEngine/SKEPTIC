/**
 * RPC access per cluster. Membership (SKPT) and payments (USDC) can run on devnet
 * while SKPT is not launched, without moving the research engines off mainnet.
 */
import { rpcUrl } from "../investigate/rpc";

export type Cluster = "mainnet" | "devnet";

export function parseCluster(v: string | undefined): Cluster {
  return (v ?? "").trim().toLowerCase() === "devnet" ? "devnet" : "mainnet";
}

/** The RPC endpoint for a cluster: the configured (Helius) one, moved to devnet when asked. */
export function clusterRpc(cluster: Cluster): string {
  const main = rpcUrl();
  if (cluster === "mainnet") return main;
  if (/mainnet\.helius-rpc\.com/i.test(main)) return main.replace(/mainnet\.helius-rpc\.com/i, "devnet.helius-rpc.com");
  return "https://api.devnet.solana.com";
}

export class ClusterRpcError extends Error {
  constructor(
    readonly method: string,
    message: string,
  ) {
    super(message);
    this.name = "ClusterRpcError";
  }
}

/** One JSON-RPC call with a timeout and two retries on rate limits / network errors. */
export async function call<T>(cluster: Cluster, method: string, params: unknown[]): Promise<T> {
  let last = "no answer";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 500 * attempt));
    const res = await fetch(clusterRpc(cluster), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    }).catch((e: unknown) => {
      last = e instanceof Error ? e.message : "network error";
      return null;
    });
    if (!res) continue;
    if (res.status === 429) {
      last = "rate limited";
      continue;
    }
    const body = (await res.json().catch(() => null)) as { result?: T; error?: { message: string } } | null;
    if (body?.error) throw new ClusterRpcError(method, `${method}: ${body.error.message}`);
    if (body && "result" in body) return body.result as T;
    last = `HTTP ${res.status}`;
  }
  throw new ClusterRpcError(method, `${method} failed on ${cluster}: ${last}`);
}
