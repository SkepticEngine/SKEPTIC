import { caller } from "@/lib/access/server";
import { featureGate } from "@/lib/features";
import { rateLimit } from "@/lib/guard";
import { resolveEvm } from "@/lib/investigate/evm/resolve";

/**
 * GET /api/investigate/evm-resolve?input=<0x address or token link>
 * Which EVM token (and chain) an input means. A bare address is looked up on DexScreener:
 * one chain → open it, several → the person picks, none → say so (they can still pick a
 * chain). Links (DexScreener, Basescan, BscScan, Etherscan) name their chain. Does not use
 * the scan allowance. Only while the `evm` feature is on.
 */
export async function GET(request: Request) {
  const input = new URL(request.url).searchParams.get("input")?.trim() ?? "";
  const off = await featureGate("investigate", "evm");
  if (off) return off;
  const who = await caller(request);
  const limited = await rateLimit(request, "chart", who.wallet);
  if (limited) return limited;
  if (!input || input.length > 300) return Response.json({ error: "invalid_input", message: "Paste a 0x address or a token link." }, { status: 400 });
  try {
    const found = await resolveEvm(input);
    if (!found) return Response.json({ error: "invalid_input", message: "That is not an EVM address or token link." }, { status: 400 });
    return Response.json(found, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json(
      { error: "unavailable", message: `The chain could not be looked up right now${e instanceof Error ? ` (${e.message})` : ""}. Pick the chain yourself.` },
      { status: 503 },
    );
  }
}
