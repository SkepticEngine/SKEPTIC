import { featureGate } from "@/lib/features";
import { connection, type NextRequest } from "next/server";
import { DEFAULT_LIMIT, getDiscoverFeed, MAX_LIMIT } from "@/lib/discover";
import { caller } from "@/lib/access/server";
import { rateLimit } from "@/lib/guard";

/**
 * GET /api/discover?limit=30
 * The DISCOVER feed as JSON, newest detection first. limit: 1-60 (default 30).
 * Served from a 60 s in-memory cache; `meta.cached` and `meta.heliusCreditsSpent` say what it cost.
 */
export async function GET(request: NextRequest) {
  await connection(); // live data: never prerender at build time
  const off = await featureGate("discover");
  if (off) return off;
  const who = await caller(request);
  const limited = await rateLimit(request, "discover", who.wallet);
  if (limited) return limited;
  const tierMax = who.membership.tier.expanded.discoverTokens;

  const raw = request.nextUrl.searchParams.get("limit");
  const asked = raw === null ? tierMax : Number(raw);
  if (!Number.isInteger(asked) || asked < 1 || asked > MAX_LIMIT) {
    return Response.json({ error: "invalid_limit", message: `limit must be a whole number from 1 to ${MAX_LIMIT}.` }, { status: 400 });
  }

  try {
    // expanded discovery: holder tiers see more tokens
    const limit = Math.min(asked, tierMax, MAX_LIMIT);
    const feed = await getDiscoverFeed({ limit });
    return Response.json(
      { ...feed, access: { tier: who.membership.tier.id, tokens: limit, max: Math.max(tierMax, DEFAULT_LIMIT) } },
      { headers: { "cache-control": "private, max-age=30" } },
    );
  } catch (e) {
    console.error("discover failed", e);
    return Response.json(
      { error: "source_unavailable", message: "The discovery sources could not be reached. Try again shortly." },
      { status: 503 },
    );
  }
}
