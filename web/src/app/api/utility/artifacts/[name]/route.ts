import { evidenceStore } from "@/lib/utility/storage";

const TYPES: Record<string, string> = {
  png: "image/png",
  txt: "text/plain; charset=utf-8",
  json: "application/json; charset=utf-8",
};

/**
 * GET /api/utility/artifacts/<name> — Live Test evidence (screenshots, execution
 * log, raw result) from the evidence store. Public, like the reports that link to
 * them. The store only accepts names matching its own pattern, so no path escapes.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/utility/artifacts/[name]">) {
  const { name } = await ctx.params;
  const data = await evidenceStore().getArtifact(name);
  if (!data) return Response.json({ error: "not_found", message: "No artifact with that name." }, { status: 404 });
  const ext = name.slice(name.lastIndexOf(".") + 1);
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": TYPES[ext] ?? "application/octet-stream",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}
