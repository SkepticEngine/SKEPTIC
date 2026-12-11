import { featureGate } from "@/lib/features";
import { caller } from "@/lib/access/server";
import { rateLimit } from "@/lib/guard";
import { EVM_CHAINS, isEvmAddress, isEvmChain } from "@/lib/chains";
import { isSolanaAddress } from "@/lib/investigate";
import { ChartError, priceHistory } from "@/lib/investigate/chart";

/**
 * GET /api/investigate/<mint>/chart?pool=<pool address>
 * 7-day price history (4h candles) for the token in that pool, from GeckoTerminal.
 * Free: it does not use the scan allowance. The pool comes from the report's
 * liquidity section. `&chain=base|bsc|ethereum` reads an EVM token's pool (only while the
 * `evm` feature is on).
 */
export async function GET(request: Request, ctx: RouteContext<"/api/investigate/[mint]/chart">) {
  const chain = new URL(request.url).searchParams.get("chain");
  const off = await featureGate("investigate", ...(chain ? (["evm"] as const) : []));
  if (off) return off;
  const who = await caller(request);
  const limited = await rateLimit(request, "chart", who.wallet);
  if (limited) return limited;

  const { mint: raw } = await ctx.params;
  const mint = decodeURIComponent(raw).trim();
  const pool = new URL(request.url).searchParams.get("pool")?.trim() ?? "";
  const evm = chain !== null;
  if (evm && !isEvmChain(chain)) return Response.json({ error: "invalid_chain", message: "Unknown chain." }, { status: 400 });
  const valid = evm ? isEvmAddress(mint) && /^0x[0-9a-fA-F]{40}([0-9a-fA-F]{24})?$/.test(pool) : isSolanaAddress(mint) && isSolanaAddress(pool);
  if (!valid) return Response.json({ error: "invalid_address", message: "A valid token and pool address are required." }, { status: 400 });

  try {
    const history = evm && isEvmChain(chain) ? await priceHistory(mint.toLowerCase(), pool.toLowerCase(), EVM_CHAINS[chain].gecko) : await priceHistory(mint, pool);
    return Response.json(history, { headers: { "cache-control": "private, max-age=300" } });
  } catch (e) {
    const status = e instanceof ChartError ? e.status : 500;
    const message = e instanceof ChartError ? e.message : "The price history could not be loaded.";
    if (!(e instanceof ChartError)) console.error("chart failed", e);
    return Response.json({ error: "chart_unavailable", message }, { status, headers: { "cache-control": "no-store" } });
  }
}
