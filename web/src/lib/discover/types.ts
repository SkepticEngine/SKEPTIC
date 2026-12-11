/** Shared types for the DISCOVER feed (SkepticProject.txt Part 3). */
import type { ScanVerdict } from "../investigate/public-scans";
import type { Evidence, Finding } from "../investigate/types";

/** Where SKEPTIC picked the token up. See sources.ts for what each one means. */
export type DetectionSource = "dexscreener-profile" | "dexscreener-community-takeover";

/** A value that was read, or a plain reason it could not be. Never a placeholder number. */
export type Field<T> = { status: "ok"; data: T } | { status: "unavailable"; reason: string };

export type ProjectLink = {
  /** "website" for project sites; otherwise the social network DexScreener reports (twitter, telegram...). */
  type: string;
  url: string;
  label: string | null;
};

export type TokenAge = {
  /**
   * When the token's age counts from: its creation (first on-chain transaction of the mint),
   * or, only when that cannot be read, its earliest trading pair on DexScreener.
   * Feeds saved before this field existed have only `firstPairAt`.
   */
  since?: string;
  ageHours: number;
  source: "mint-creation" | "dexscreener-earliest-pair";
  /** Earliest trading pair seen on DexScreener (null when it lists none). */
  firstPairAt: string | null;
};

export type LiquidityInfo = {
  /** Sum of USD liquidity DexScreener reports across the token's pools. */
  dexLiquidityUsd: number;
  poolCount: number;
  largestPool: { dex: string; pairAddress: string; url: string; quoteSymbol: string; liquidityUsd: number | null } | null;
  /**
   * pump.fun bonding curve read on-chain, when the token launched there.
   * `realSol` is null when the curve is quoted in another token (e.g. PUMP);
   * `quoteAmount` is the reserve in `quoteSymbol` either way.
   */
  bondingCurve: { address: string; realSol: number | null; quoteSymbol: string; quoteAmount: number | null; complete: boolean } | null;
};

export type HolderCount = {
  /** Distinct wallets holding a non-zero balance (pools and curves count as one holder each). */
  count: number;
  /** True when counting stopped at the page cap: the real number is at least `count`. */
  lowerBound: boolean;
  source: "helius-das-getTokenAccounts";
  countedAt: string;
};

/**
 * h24 volume is summed over all pools. m5 / h1 volume, transactions and price
 * change come from DexScreener's main pool for the token.
 */
export type MarketActivity = {
  priceUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  volume: { m5: number | null; h1: number | null; h24: number | null };
  txns: { h1: { buys: number; sells: number } | null; h24: { buys: number; sells: number } | null };
  priceChangePct: { h1: number | null; h24: number | null };
};

/** One utility signal, copied from a stored Proof of Utility report's observations. */
export type UtilitySignal = {
  kind: "public-app" | "demo" | "github-repo" | "recent-activity" | "verification-report";
  /** The report observations this signal comes from, verbatim. */
  labels: string[];
  evidence: Evidence[];
};

/**
 * Utility evidence from the latest stored Proof of Utility report whose input
 * included this mint (see utility.ts). Nothing here is filled from guesses:
 * "not_checked" means no such report exists or it could not be read.
 */
export type UtilityEvidence =
  | { status: "not_checked"; reason: string }
  | {
      status: "checked";
      reportId: string;
      checkedAt: string;
      reportUrl: string | null;
      /** The report's classification label (one of the five, verbatim). */
      classification: string;
      /** Live Test outcome when the report ran one, else null. */
      liveTest: "passed" | "inconclusive" | null;
      signals: UtilitySignal[];
    };

export type DiscoverItem = {
  mint: string;
  name: string | null;
  symbol: string | null;
  icon: string | null;
  /** Team-written description from DexScreener. Unverified. */
  description: string | null;
  detection: {
    source: DetectionSource;
    /** When this SKEPTIC server first saw the token in the source (sources give no timestamp). */
    firstSeenAt: string;
    sourceUrl: string;
  };
  age: Field<TokenAge>;
  liquidity: Field<LiquidityInfo>;
  holders: Field<HolderCount>;
  market: Field<MarketActivity>;
  /**
   * Cheap observable checks from the Investigate engine (mint / freeze authority,
   * Token-2022 extensions, liquidity, token age). Not a risk level: the full
   * classification needs the Investigate report.
   */
  riskIndicators: Field<Finding[]>;
  links: ProjectLink[];
  utility: UtilityEvidence;
  /** Investigation shortcut: the UI links to /investigate/<mint> and the API below. */
  investigate: { mint: string; api: string };
  /**
   * The latest public (free-tier, anonymous) Investigate scan of this token: level, score,
   * one-line reason, and the price then, so the UI can show how far it moved since.
   * Null when nobody has scanned it on the free tier.
   */
  scan: ScanVerdict | null;
};

export type DiscoverFeed = {
  version: 1;
  generatedAt: string;
  items: DiscoverItem[];
  meta: {
    sources: DetectionSource[];
    /** Helius credits spent building this response (0 when every value came from cache). */
    heliusCreditsSpent: number;
    cached: boolean;
    notes: string[];
  };
  disclaimer: string;
};
