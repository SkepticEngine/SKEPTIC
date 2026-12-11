import { caller } from "@/lib/access/server";
import { isEvmAddress } from "@/lib/chains";
import { featureGate } from "@/lib/features";
import { rateLimit } from "@/lib/guard";
import { resolveEvm } from "@/lib/investigate/evm/resolve";

/**
 * GET /api/investigate/evm-resolve?input=<0x contract address>
 * Which chain an EVM contract address is a token on, looked up on DexScreener: one chain →
 * open it, several → the person picks, none → say so (they can still pick a chain). Links
 * are not accepted: Investigate takes a contract address only. Does not use the scan
 * allowance. Only while the `evm` feature is on.
 */
export async function GET(request: Request) {
  const input = new URL(request.url).searchParams.get("input")?.trim() ?? "";
  const off = await featureGate("investigate", "evm");
  if (off) return off;
  const who = await caller(request);
  const limited = await rateLimit(request, "chart", who.wallet);
  if (limited) return limited;
  if (!isEvmAddress(input)) return Response.json({ error: "invalid_input", message: "Paste the token's 0x contract address." }, { status: 400 });
  try {
    const found = await resolveEvm(input);
    if (!found) return Response.json({ error: "invalid_input", message: "That is not an EVM contract address." }, { status: 400 });
    return Response.json(found, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json(
      { error: "unavailable", message: `The chain could not be looked up right now${e instanceof Error ? ` (${e.message})` : ""}. Pick the chain yourself.` },
      { status: 503 },
    );
  }
}
