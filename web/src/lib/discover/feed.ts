/**
 * Builds the DISCOVER feed: detected tokens (sources.ts) enriched with
 * market data (one DexScreener batch per 30 tokens), a Helius holder count,
 * and the Investigate engine's cheap checks. The full Investigate report is
 * never run here.
 *
 * Helius credits per refresh (1 credit per standard RPC call, 10 per DAS page):
 *   per token not in cache: getAccountInfo mint (1) + pump.fun curve (1, pump
 *   tokens only) + holder pages (10 each, at most MAX_PAGES = 3)
 *   → 12 credits for a typical new token (< 1,000 holders), 32 at most.
 *   A cold feed of 30 tokens costs roughly 300-400 credits. Within the TTLs
 *   below a refresh costs 0; after them only expired values are re-read.
 *   `meta.heliusCreditsSpent` reports the exact figure for each response.
 */
import { ageFromCreationFinding, contractFindings, ageFromPairFinding, liquidityFindings } from "../investigate/findings";
import { firstActivityAt } from "../investigate/deployer";
import { fetchMarket } from "../investigate/market";
import { fetchMint, NotAMintError } from "../investigate/mint";
import { curveSummary, fetchBondingCurve, type BondingCurve } from "../investigate/pumpfun";
import { describeError } from "../investigate/rpc";
import type { Finding, MintData } from "../investigate/types";
import { mapLimit, TtlCache } from "./cache";
import { countHolders, heliusAvailable, MAX_PAGES } from "./holders";
import { fetchMarkets, type TokenMarket } from "./market";
import { pollDetections, type Detected } from "./sources";
import type { DiscoverFeed, DiscoverItem, Field, HolderCount, ProjectLink } from "./types";
import { after } from "next/server";
import { loadSnapshot, saveSnapshot } from "./snapshot";
import { attachUtility } from "./utility";
import { latestScansFor, type ScanVerdict } from "../investigate/public-scans";

const MIN = 60_000;
export const TTL = {
  feed: 1 * MIN,
  /**
   * An older feed is still served at once (and rebuilt in the background) up to this age.
   * The page shows when the feed was built, so an older one is never passed off as live.
   */
  feedStale: 120 * MIN,
  mint: 30 * MIN,
  curveActive: 2 * MIN,
  curveComplete: 24 * 60 * MIN,
  holders: 15 * MIN,
  failure: 1 * MIN,
};

export const DEFAULT_LIMIT = 30;
export const MAX_LIMIT = 60;
const RPC_CONCURRENCY = 8;

type Outcome<T> = { ok: true; value: T } | { ok: false; reason: string };

const mintCache = new TtlCache<Outcome<MintData>>(TTL.mint);
const curveCache = new TtlCache<Outcome<BondingCurve | null>>(TTL.curveActive);
const holderCache = new TtlCache<Outcome<HolderCount>>(TTL.holders);
const poolsCache = new TtlCache<Outcome<Awaited<ReturnType<typeof fetchMarket>>>>(TTL.feed);
/** Latest built feed per limit (stale-while-revalidate, see getDiscoverFeed). */
const latest = new Map<number, { value: DiscoverFeed; at: number }>();
const building = new Map<number, Promise<DiscoverFeed>>();

const failTtl = <T>(o: Outcome<T>, okTtl: number) => (o.ok ? okTtl : TTL.failure);

async function attempt<T>(fn: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    return { ok: false, reason: e instanceof NotAMintError ? e.message : describeError(e) };
  }
}

const toField = <T>(o: Outcome<T>): Field<T> => (o.ok ? { status: "ok", data: o.value } : { status: "unavailable", reason: o.reason });

/** pump.fun mints end in "pump"; DexScreener may also list the curve pair. */
const maybePump = (mint: string, m: TokenMarket | undefined) => mint.endsWith("pump") || !!m?.hasPumpCurvePair;

function mergeLinks(a: ProjectLink[], b: ProjectLink[]): ProjectLink[] {
  const seen = new Set<string>();
  return [...a, ...b].filter((l) => {
    const k = l.url.replace(/\/+$/, "").toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function enrich(
  d: Detected,
  market: TokenMarket | undefined,
  marketError: string | undefined,
  spend: (credits: number) => void,
): Promise<DiscoverItem> {
  // The batch endpoint returns only each token's main pool. For pool count,
  // total liquidity and the earliest pair (token age) read every pool with the
  // engine's reader (DexScreener token-pairs, no Helius credits).
  const [poolsR, mintR] = await Promise.all([
    market ? poolsCache.getOrLoad(d.mint, () => attempt(() => fetchMarket(d.mint))) : null,
    mintCache.getOrLoad(d.mint, () => attempt(() => fetchMint(d.mint)), (o) => failTtl(o, TTL.mint)),
  ]);
  if (market && poolsR) {
    const pools = poolsR.value;
    if (pools.ok && pools.value.pairCount > 0) {
      const { name: _n, symbol: _s, ...liq } = pools.value;
      void _n;
      void _s;
      market = { ...market, liquidity: liq, activity: { ...market.activity, volume: { ...market.activity.volume, h24: liq.volume24hUsd } } };
    }
  }
  if (!mintR.hit) spend(1);
  const isMint = mintR.value.ok;

  const [curveR, holdersR, createdAt] = await Promise.all([
    isMint && maybePump(d.mint, market)
      ? curveCache
          .getOrLoad(d.mint, () => attempt(() => fetchBondingCurve(d.mint)), (o) =>
            o.ok && o.value?.complete ? TTL.curveComplete : failTtl(o, TTL.curveActive),
          )
          .then((r) => {
            if (!r.hit) spend(1);
            return r.value;
          })
      : Promise.resolve<Outcome<BondingCurve | null>>({ ok: true, value: null }),
    isMint
      ? holderCache
          .getOrLoad(
            d.mint,
            () =>
              attempt(async () => {
                const { result, credits } = await countHolders(d.mint);
                spend(credits);
                return result;
              }),
            (o) => failTtl(o, TTL.holders),
          )
          .then((r) => r.value)
      : Promise.resolve<Outcome<HolderCount>>({ ok: false, reason: "Not counted: the token mint could not be read." }),
    // token age from the mint's first transaction (its creation), not from its first trading pair
    isMint ? firstActivityAt(d.mint) : Promise.resolve(null),
  ]);

  const curve = curveR.ok ? curveR.value : null;
  // Curves quoted in another token (e.g. PUMP) hold that token, not SOL: the engine reads
  // the quote mint from the curve and reports the reserve in that token.
  const engineCurve = curve ? curveSummary(curve, market?.pumpCurveQuote) : null;
  const bondingCurve = engineCurve
    ? { address: engineCurve.address, realSol: engineCurve.realSol, quoteSymbol: engineCurve.quoteSymbol, quoteAmount: engineCurve.quoteAmount, complete: engineCurve.complete }
    : null;

  // Market / liquidity / age
  let liquidity: DiscoverItem["liquidity"];
  let marketField: DiscoverItem["market"];
  let age: DiscoverItem["age"] = { status: "unavailable", reason: "The token's creation time could not be read." };
  if (marketError) {
    const reason = `Market data unavailable: ${marketError}`;
    liquidity = marketField = age = { status: "unavailable", reason };
  } else if (!market) {
    liquidity = { status: "ok", data: { dexLiquidityUsd: 0, poolCount: 0, largestPool: null, bondingCurve } };
    marketField = { status: "unavailable", reason: "DexScreener lists no trading pair for this token yet." };
    age = { status: "unavailable", reason: "The token's creation time could not be read." };
  } else {
    const top = market.liquidity.pairs[0];
    liquidity = {
      status: "ok",
      data: {
        dexLiquidityUsd: market.liquidity.totalLiquidityUsd,
        poolCount: market.liquidity.pairCount,
        largestPool: top ? { dex: top.dex, pairAddress: top.pairAddress, url: top.url, quoteSymbol: top.quoteSymbol, liquidityUsd: top.liquidityUsd } : null,
        bondingCurve,
      },
    };
    marketField = { status: "ok", data: market.activity };
  }
  // Token age: the mint's creation on chain; the earliest trading pair only when that cannot be read.
  if (!marketError) {
    const firstPair = market?.liquidity.earliestPairAt ?? null;
    const since = createdAt ?? firstPair;
    if (since) {
      age = {
        status: "ok",
        data: {
          since,
          ageHours: Math.round(((Date.now() - Date.parse(since)) / 3_600_000) * 10) / 10,
          source: createdAt ? "mint-creation" : "dexscreener-earliest-pair",
          firstPairAt: firstPair,
        },
      };
    } else if (market) {
      age = { status: "unavailable", reason: "Neither the token's creation nor its first trading pair could be read." };
    }
  }

  // Risk indicators: the engine's cheap findings, nothing invented here.
  let riskIndicators: Field<Finding[]>;
  if (!mintR.value.ok) {
    riskIndicators = { status: "unavailable", reason: mintR.value.reason };
  } else {
    const findings = [...contractFindings(d.mint, mintR.value.value)];
    if (!marketError) {
      const liq = {
        ...(market?.liquidity ?? {
          totalLiquidityUsd: 0,
          pairCount: 0,
          pricedPairCount: 0,
          priceUsd: null,
          fdvUsd: null,
          marketCapUsd: null,
          volume24hUsd: null,
          earliestPairAt: null,
          pairs: [],
        }),
        bondingCurve: engineCurve,
      };
      // Without a curve read we cannot tell "no liquidity" from "still on the curve".
      if (curveR.ok) findings.push(...liquidityFindings(d.mint, liq));
      const ageF = createdAt ? ageFromCreationFinding(d.mint, createdAt) : ageFromPairFinding(liq);
      if (ageF) findings.push(ageF);
    }
    riskIndicators = { status: "ok", data: findings };
  }

  const mintData = mintR.value.ok ? mintR.value.value : null;
  return {
    mint: d.mint,
    name: market?.name ?? (mintData?.embeddedMetadata?.name || null),
    symbol: market?.symbol ?? (mintData?.embeddedMetadata?.symbol || null),
    icon: market?.icon ?? d.icon,
    description: d.description,
    detection: { source: d.source, firstSeenAt: d.firstSeenAt, sourceUrl: d.sourceUrl },
    age,
    liquidity,
    holders: toField(holdersR),
    market: marketField,
    riskIndicators,
    links: mergeLinks(d.links, market?.links ?? []),
    // Replaced after the feed cache by attachUtility (stored Proof of Utility reports).
    utility: { status: "not_checked", reason: "No stored Proof of Utility report for this mint yet." },
    investigate: { mint: d.mint, api: `/api/investigate/${d.mint}` },
    // Replaced after the feed cache by the latest public scan (attachScans).
    scan: null,
  };
}

/**
 * Runs a background refresh after the response is sent. On a serverless host the work
 * is kept alive with `after()`; outside a request (scripts) it simply runs.
 */
function inBackground(task: () => Promise<void>): void {
  const run = () => task().catch((e) => console.error("discover background refresh failed", e));
  try {
    after(run);
  } catch {
    void run();
  }
}

/** Builds the feed for `limit` once, even when many requests ask at the same time. */
function rebuild(limit: number): Promise<DiscoverFeed> {
  let p = building.get(limit);
  if (!p) {
    p = buildFeed(limit)
      .then(async (value) => {
        latest.set(limit, { value, at: Date.now() });
        await saveSnapshot(limit, value);
        return value;
      })
      .finally(() => building.delete(limit));
    building.set(limit, p);
  }
  return p;
}

/** The newest stored feed that covers `limit` tokens (a longer one is cut down). */
function stored(limit: number): { value: DiscoverFeed; at: number } | null {
  let best: { value: DiscoverFeed; at: number } | null = null;
  for (const [n, entry] of latest) {
    if (n < limit) continue;
    if (!best || entry.at > best.at) best = entry;
  }
  return best && { at: best.at, value: { ...best.value, items: best.value.items.slice(0, limit) } };
}

/**
 * The feed, newest detection first. Stale-while-revalidate: a feed younger than
 * TTL.feed is served as is; one younger than TTL.feedStale is served at once while a
 * fresh one is built in the background; only with nothing usable does the caller wait
 * for a build (about 10 s cold). A server with nothing in memory first reads the last
 * feed saved in Postgres (snapshot.ts), so a quiet or freshly started site still answers
 * at once.
 */
export async function getDiscoverFeed(opts: { limit?: number } = {}): Promise<DiscoverFeed> {
  const limit = Math.min(Math.max(1, Math.floor(opts.limit ?? DEFAULT_LIMIT)), MAX_LIMIT);
  let have = stored(limit);
  if (!have) {
    const snap = await loadSnapshot(limit);
    if (snap) {
      latest.set(snap.tokens, { value: snap.feed, at: snap.at });
      have = stored(limit);
    }
  }
  const age = have ? Date.now() - have.at : Infinity;

  let value: DiscoverFeed;
  let fresh = false;
  if (have && age < TTL.feedStale) {
    value = have.value;
    if (age >= TTL.feed) inBackground(() => rebuild(limit).then(() => undefined));
  } else {
    value = await rebuild(limit);
    fresh = true;
  }
  // Utility evidence and scan verdicts are read after the cache, so a report saved or a
  // scan run a moment ago shows at once.
  const [withUtility, scans] = await Promise.all([
    attachUtility(value.items),
    latestScansFor(value.items.map((i) => i.mint)).catch((e) => {
      console.error("discover scan verdicts unreadable", e);
      return new Map<string, ScanVerdict>();
    }),
  ]);
  const items = withUtility.map((i) => ({ ...i, scan: scans.get(i.mint) ?? null }));
  return { ...value, items, meta: fresh ? value.meta : { ...value.meta, cached: true, heliusCreditsSpent: 0 } };
}

async function buildFeed(limit: number): Promise<DiscoverFeed> {
  const { detected, errors } = await pollDetections();
  const picked = detected.slice(0, limit);
  const { markets, failed } = await fetchMarkets(picked.map((d) => d.mint));

  let credits = 0;
  const spend = (c: number) => {
    credits += c;
  };
  const items = await mapLimit(picked, RPC_CONCURRENCY, (d) => enrich(d, markets.get(d.mint), failed.get(d.mint), spend));

  const notes = [
    "Tokens appear when their team publishes a DexScreener profile or a community takeover is filed. New mints that do neither are not listed.",
    "Listing does not imply endorsement or guaranteed legitimacy. Links and descriptions are supplied by the token's team and are unverified.",
    "Risk indicators are individual observable checks, not a risk level. Open the investigation for the full report.",
    "Utility evidence comes only from stored Proof of Utility reports whose input included the token mint (the latest one is shown). Reports run from a URL, repository or program alone are not matched to a token.",
    `Holder counts come from Helius and stop at ${(MAX_PAGES * 1000).toLocaleString("en-US")} holders (shown as "at least").`,
    ...(heliusAvailable() ? [] : ["No Helius RPC is configured, so holder counts are unavailable."]),
    ...errors.map((e) => `Source error: ${e}`),
  ];

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    items,
    meta: {
      sources: ["dexscreener-profile", "dexscreener-community-takeover"],
      heliusCreditsSpent: credits,
      cached: false,
      notes,
    },
    disclaimer: "SKEPTIC shows observable facts for research, not financial advice. Being listed here does not mean a token is safe or endorsed.",
  };
}
