import { connection } from "next/server";
import { getCaseOfTheDay } from "@/lib/prologue/case";

export const maxDuration = 120;

/**
 * GET /api/prologue/case — the prologue's "case of the day": one token from today's
 * Discover feed with one real exhibit per lead. Built once per UTC day.
 */
export async function GET() {
  await connection();
  try {
    const c = await getCaseOfTheDay();
    return Response.json(c, { headers: { "cache-control": "public, max-age=300" } });
  } catch (e) {
    console.error("prologue case failed", e);
    return Response.json(
      { error: "case_unavailable", message: "Today's case could not be prepared. The prologue continues without live data." },
      { status: 503 },
    );
  }
}
