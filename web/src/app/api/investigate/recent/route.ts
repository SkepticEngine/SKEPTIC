import { featureGate, featureOn } from "@/lib/features";
import { investigatedTokenCount, recentPublicScans } from "@/lib/investigate/public-scans";

/**
 * GET /api/investigate/recent?limit=24: tokens recently investigated by free users
 * (anonymous: token and result only). Public, read-only, cached for 20 seconds on the server.
 * `limit` is 1–48 (default 8): the page asks for as many as fit on the screen.
 */
export async function GET(request: Request) {
  // read the request before the try: Next stops prerendering here with an error the catch must not swallow
  const asked = Number(new URL(request.url).searchParams.get("limit"));
  const limit = Number.isInteger(asked) ? Math.min(48, Math.max(1, asked)) : 8;
  const off = await featureGate("investigate");
  if (off) return off;
  try {
    const [all, tokens, evm] = await Promise.all([recentPublicScans(limit), investigatedTokenCount(), featureOn("evm")]);
    // EVM tokens are stored as "<chain>:<address>"; they are listed only while that feature is on
    const items = evm ? all : all.filter((i) => !i.mint.includes(":"));
    return Response.json({ items, tokens }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("recent scans failed", e);
    return Response.json({ error: "internal", message: "Recent scans are unavailable right now." }, { status: 503 });
  }
}
