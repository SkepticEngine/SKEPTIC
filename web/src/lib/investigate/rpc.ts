/**
 * Minimal Solana JSON-RPC client.
 * Set SOLANA_RPC_URL to a dedicated provider (Helius, Triton, QuickNode...).
 * The public endpoint works for light use but rate-limits heavy calls such as
 * getTokenLargestAccounts.
 */

const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";
const TIMEOUT_MS = 20_000;

const HELIUS_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * SOLANA_RPC_URL may be a full RPC URL, or just a Helius API key
 * (then the Helius mainnet URL is built from it). HELIUS_API_KEY also works.
 */
export function rpcUrl(): string {
  const raw = (process.env.SOLANA_RPC_URL ?? "").trim().replace(/^["']|["']$/g, "");
  const heliusKey = (process.env.HELIUS_API_KEY ?? "").trim();

  if (/^https?:\/\//i.test(raw)) return raw;
  if (HELIUS_KEY.test(raw)) return `https://mainnet.helius-rpc.com/?api-key=${raw}`;
  if (HELIUS_KEY.test(heliusKey)) return `https://mainnet.helius-rpc.com/?api-key=${heliusKey}`;
  return PUBLIC_RPC;
}

/** True when running on the shared public endpoint (expect rate limits). */
export function usingPublicRpc(): boolean {
  return rpcUrl() === PUBLIC_RPC;
}

export class RpcError extends Error {
  constructor(
    readonly method: string,
    readonly code: number | undefined,
    message: string,
  ) {
    super(message);
    this.name = "RpcError";
  }

  get rateLimited() {
    return this.code === 429;
  }
}

/** JSON-RPC errors where the provider itself is briefly overloaded, worth another try. */
const BUSY = /overloaded|try again|temporarily unavailable|timed? ?out/i;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function rpc<T>(method: string, params: unknown[], retries = 3): Promise<T> {
  let lastError: RpcError | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(600 * 2 ** (attempt - 1));

    let res: Response;
    try {
      res = await fetch(rpcUrl(), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (e) {
      lastError = new RpcError(method, undefined, `RPC request failed: ${(e as Error).message}`);
      continue;
    }

    const body = (await res.json().catch(() => null)) as
      | { result?: T; error?: { code: number; message: string } }
      | null;

    if (res.status === 429 || body?.error?.code === 429) {
      lastError = new RpcError(method, 429, "Rate limited by the RPC provider");
      continue;
    }
    if (body?.error) {
      const error = new RpcError(method, body.error.code, body.error.message);
      if (!BUSY.test(body.error.message)) throw error;
      lastError = error;
      continue;
    }
    if (!res.ok || !body) {
      lastError = new RpcError(method, res.status, `RPC responded with HTTP ${res.status}`);
      continue;
    }
    return body.result as T;
  }

  throw lastError ?? new RpcError(method, undefined, "RPC request failed");
}

/** Human-readable reason for a failed section, without leaking the RPC URL or keys. */
export function describeError(e: unknown): string {
  if (e instanceof RpcError) {
    if (e.rateLimited) {
      return usingPublicRpc()
        ? "The public Solana RPC rate-limited this request. A dedicated RPC (SOLANA_RPC_URL) is needed for this check."
        : "The RPC provider rate-limited this request. Try again shortly.";
    }
    if (BUSY.test(e.message)) return "The Solana data provider is busy right now. Try again in a moment.";
    return `RPC error on ${e.method}: ${e.message}`;
  }
  return e instanceof Error ? e.message : "Unknown error";
}
