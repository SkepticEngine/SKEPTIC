import { evidenceStore } from "@/lib/utility/storage";

/** GET /api/utility/<report id> — a stored Proof of Utility report. */
export async function GET(_request: Request, ctx: RouteContext<"/api/utility/[id]">) {
  const { id } = await ctx.params;
  const report = await evidenceStore().get(id);
  if (!report) return Response.json({ error: "not_found", message: "No report with that id." }, { status: 404 });
  return Response.json(report);
}
