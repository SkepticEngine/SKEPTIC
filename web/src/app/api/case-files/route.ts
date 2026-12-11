import { featureGate } from "@/lib/features";
import { jsonError, readJson } from "@/lib/auth/request";
import { getMembership } from "@/lib/membership";
import { audit } from "@/lib/guard";
import { listCaseFiles, saveInvestigation, saveUtility } from "@/lib/saved";
import { noStore, requireWallet, savedError } from "@/lib/saved/http";

/** GET /api/case-files[?target=<mint|url>] — the signed-in wallet's saved reports, newest first. */
export async function GET(request: Request) {
  const wallet = await requireWallet(request);
  if (wallet instanceof Response) return wallet;
  const target = new URL(request.url).searchParams.get("target") ?? undefined;
  try {
    return Response.json({ items: await listCaseFiles(wallet, target) }, { headers: noStore });
  } catch (e) {
    return savedError(e);
  }
}

/**
 * POST /api/case-files
 *   { kind: "investigation", report }  — saves the Investigate report as shown
 *   { kind: "utility", reportId }      — saves a stored Proof of Utility report
 */
export async function POST(request: Request) {
  const off = await featureGate("case_files");
  if (off) return off;
  const wallet = await requireWallet(request, true);
  if (wallet instanceof Response) return wallet;
  const body = await readJson(request, 2_500_000); // a full Investigate report
  try {
    const { tier } = await getMembership(wallet);
    const saved =
      body?.kind === "investigation"
        ? await saveInvestigation(wallet, body.report, tier)
        : body?.kind === "utility" && typeof body.reportId === "string"
          ? await saveUtility(wallet, body.reportId, tier)
          : null;
    if (saved) {
      audit(request, { action: "case_file.save", wallet, target: saved.id, meta: { kind: body?.kind } });
      return Response.json(saved, { status: 201, headers: noStore });
    }
    return jsonError(400, "invalid_body", "Send { kind: \"investigation\", report } or { kind: \"utility\", reportId }.");
  } catch (e) {
    return savedError(e);
  }
}
