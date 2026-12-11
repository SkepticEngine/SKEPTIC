import { jsonError } from "@/lib/auth/request";
import { audit } from "@/lib/guard";
import { deleteCaseFile, getCaseFile } from "@/lib/saved";
import { noStore, requireWallet, savedError } from "@/lib/saved/http";

/** GET /api/case-files/<id> — one saved report, exactly as it was saved. */
export async function GET(request: Request, ctx: RouteContext<"/api/case-files/[id]">) {
  const wallet = await requireWallet(request);
  if (wallet instanceof Response) return wallet;
  const { id } = await ctx.params;
  try {
    const file = await getCaseFile(wallet, id);
    if (!file) return jsonError(404, "not_found", "That case file was not found.");
    return Response.json(file, { headers: noStore });
  } catch (e) {
    return savedError(e);
  }
}

/** DELETE /api/case-files/<id> */
export async function DELETE(request: Request, ctx: RouteContext<"/api/case-files/[id]">) {
  const wallet = await requireWallet(request, true);
  if (wallet instanceof Response) return wallet;
  const { id } = await ctx.params;
  try {
    await deleteCaseFile(wallet, id);
    audit(request, { action: "case_file.delete", wallet, target: id });
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return savedError(e);
  }
}
