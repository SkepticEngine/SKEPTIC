import { getSession } from "@/lib/auth/session";

/** GET /api/auth/session → { session: { address, expiresAt } | null } */
export async function GET() {
  const session = await getSession();
  return Response.json({ session }, { headers: { "cache-control": "no-store" } });
}
