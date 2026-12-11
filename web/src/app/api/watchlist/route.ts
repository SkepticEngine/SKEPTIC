import { featureGate } from "@/lib/features";
import { readJson } from "@/lib/auth/request";
import { getMembership } from "@/lib/membership";
import { audit } from "@/lib/guard";
import { addToWatchlist, listWatchlist } from "@/lib/saved";
import { noStore, requireWallet, savedError } from "@/lib/saved/http";

/** GET /api/watchlist — the signed-in wallet's saved tokens (newest first) and its slot limit. */
export async function GET(request: Request) {
  const wallet = await requireWallet(request);
  if (wallet instanceof Response) return wallet;
  try {
    const { tier } = await getMembership(wallet);
    return Response.json(await listWatchlist(wallet, tier), { headers: noStore });
  } catch (e) {
    return savedError(e);
  }
}

/** POST /api/watchlist   body: { mint, label? } — saves a token. Saving it twice is fine. */
export async function POST(request: Request) {
  const off = await featureGate("watchlist");
  if (off) return off;
  const wallet = await requireWallet(request, true);
  if (wallet instanceof Response) return wallet;
  const body = await readJson(request);
  const mint = typeof body?.mint === "string" ? body.mint.trim() : "";
  const label = typeof body?.label === "string" ? body.label : null;
  try {
    const { tier } = await getMembership(wallet);
    const item = await addToWatchlist(wallet, mint, label, tier);
    audit(request, { action: "watchlist.add", wallet, target: item.mint });
    return Response.json(item, { status: 201, headers: noStore });
  } catch (e) {
    return savedError(e);
  }
}
