/**
 * "Recently detected" tokens.
 *
 * Source choice: DexScreener's public, key-less endpoints
 *   - /token-profiles/latest/v1        tokens whose team just published a DexScreener profile
 *   - /community-takeovers/latest/v1   tokens just claimed by a community takeover (CTO)
 * Both are documented, rate limited at 60 req/min, cost no Helius credits, and
 * give a project description plus website / social links, which DISCOVER needs.
 *
 * Limits (say these in the UI, do not hide them):
 *   - They are NOT every new Solana mint. A token appears only when someone
 *     publishes a profile (DexScreener charges for this) or files a CTO. Tokens
 *     that never do so are missing, and listing here is not an endorsement.
 *   - Each endpoint returns only its latest ~30 entries across all chains, with
 *     no timestamp. We keep a rolling memory of what this server has seen and
 *     stamp `firstSeenAt` ourselves, so the feed grows past 30 while the
 *     process lives (per instance; resets on restart until Redis exists).
 *   - Paid boosts (/token-boosts) are deliberately not used: they are
 *     advertising and would turn the feed into a promotion list.
 * A full "every new mint" feed would need a Helius webhook / stream on the
 * pump.fun and token programs; that is a later, credit-heavier step.
 */
import type { DetectionSource, ProjectLink } from "./types";

const DEX = "https://api.dexscreener.com";
const TIMEOUT_MS = 15_000;

type RawProfile = {
  url: string;
  chainId: string;
  tokenAddress: string;
  icon?: string;
  description?: string;
  links?: { type?: string; label?: string; url: string }[];
};

export type Detected = {
  mint: string;
  source: DetectionSource;
  sourceUrl: string;
  firstSeenAt: string;
  icon: string | null;
  description: string | null;
  links: ProjectLink[];
};

// Inserted in this order, so on the same poll profiles (usually brand-new tokens) list above takeovers (often older tokens).
const ENDPOINTS: { path: string; source: DetectionSource }[] = [
  { path: "/community-takeovers/latest/v1", source: "dexscreener-community-takeover" },
  { path: "/token-profiles/latest/v1", source: "dexscreener-profile" },
];

const MAX_REMEMBERED = 200;
const FORGET_AFTER_MS = 48 * 3_600_000;

/** Rolling memory of detections, newest first by firstSeenAt. */
const seen = new Map<string, Detected>();

export function toProjectLinks(raw: { type?: string; label?: string; url: string }[] | undefined): ProjectLink[] {
  const out: ProjectLink[] = [];
  for (const l of raw ?? []) {
    if (!l?.url || !/^https?:\/\//i.test(l.url)) continue;
    out.push({ type: l.type ?? "website", url: l.url, label: l.label ?? null });
  }
  return out;
}

async function fetchEndpoint(path: string): Promise<RawProfile[]> {
  const res = await fetch(`${DEX}${path}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error(`DexScreener ${path} responded with HTTP ${res.status}`);
  const body = (await res.json()) as RawProfile[] | RawProfile | null;
  return Array.isArray(body) ? body : body ? [body] : [];
}

/**
 * Polls the sources, merges new Solana tokens into the rolling memory and
 * returns everything remembered, newest first. Source failures are reported,
 * not thrown, as long as at least one source answered.
 */
export async function pollDetections(): Promise<{ detected: Detected[]; errors: string[] }> {
  const results = await Promise.allSettled(ENDPOINTS.map((e) => fetchEndpoint(e.path)));
  const errors: string[] = [];
  const now = Date.now();

  results.forEach((r, i) => {
    const { source } = ENDPOINTS[i];
    if (r.status === "rejected") {
      errors.push((r.reason as Error).message);
      return;
    }
    // The endpoint lists newest first; insert oldest first so ordering by firstSeenAt holds.
    for (const p of [...r.value].reverse()) {
      if (p.chainId !== "solana" || !p.tokenAddress) continue;
      const prev = seen.get(p.tokenAddress);
      const links = toProjectLinks(p.links);
      if (prev) {
        // Keep the first sighting, refresh the team-supplied fields.
        prev.links = links.length ? links : prev.links;
        prev.description = p.description?.trim() || prev.description;
        prev.icon = p.icon ?? prev.icon;
        continue;
      }
      seen.set(p.tokenAddress, {
        mint: p.tokenAddress,
        source,
        sourceUrl: p.url,
        firstSeenAt: new Date(now).toISOString(),
        icon: p.icon && /^https?:\/\//.test(p.icon) ? p.icon : null,
        description: p.description?.trim() || null,
        links,
      });
    }
  });

  if (errors.length === ENDPOINTS.length) throw new Error(`No discovery source answered. ${errors.join(" ")}`);

  for (const [mint, d] of seen) if (now - Date.parse(d.firstSeenAt) > FORGET_AFTER_MS) seen.delete(mint);
  const detected = [...seen.values()].reverse(); // Map keeps insertion order: newest last.
  for (const d of detected.slice(MAX_REMEMBERED)) seen.delete(d.mint);

  return { detected: detected.slice(0, MAX_REMEMBERED), errors };
}
