import { audit } from "@/lib/guard";
import { removeFromWatchlist } from "@/lib/saved";
import { noStore, requireWallet, savedError } from "@/lib/saved/http";

/** DELETE /api/watchlist/<mint> — removes a token from the signed-in wallet's watchlist. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/watchlist/[mint]">) {
  const wallet = await requireWallet(request, true);
  if (wallet instanceof Response) return wallet;
  const { mint } = await ctx.params;
  try {
    await removeFromWatchlist(wallet, decodeURIComponent(mint));
    audit(request, { action: "watchlist.remove", wallet, target: decodeURIComponent(mint) });
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return savedError(e);
  }
}
