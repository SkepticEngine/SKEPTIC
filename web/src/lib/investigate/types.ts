/** Shared types for the Investigate engine. */

/** How much a single finding matters. `ok` and `info` never raise the risk level. */
export type Severity = "ok" | "info" | "moderate" | "elevated" | "high";

/** The only four risk levels the product may show (DESIGN-BRIEF §3). */
export type RiskLevel = "LOW" | "MODERATE" | "ELEVATED" | "HIGH";

export type SectionId = "contract" | "metadata" | "holders" | "liquidity" | "deployer" | "activity";

/** Every finding must point at something a user can check themselves. */
export type Evidence = { label: string; url: string };

export type Finding = {
  id: string;
  section: SectionId;
  severity: Severity;
  /** Observable fact, never a verdict ("Mint authority revoked", not "Safe"). */
  title: string;
  detail: string;
  evidence: Evidence[];
};

/** A section either has data or says plainly why it does not. No placeholders. */
export type Section<T> =
  | { status: "ok"; data: T }
  | { status: "unavailable"; reason: string };

export type TokenProgram = "spl-token" | "token-2022";

export type MintData = {
  program: TokenProgram;
  decimals: number;
  /** Raw supply in base units (string to keep full precision). */
  supplyRaw: string;
  supply: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  /** Token-2022 extensions that matter for holders. */
  extensions: {
    permanentDelegate: string | null;
    transferHookProgram: string | null;
    transferFeeBps: number | null;
    transferFeeAuthority: string | null;
    defaultFrozen: boolean;
    nonTransferable: boolean;
    mintCloseAuthority: string | null;
    pausableAuthority: string | null;
    paused: boolean;
    confidentialTransfers: boolean;
    names: string[];
  };
  /** Token-2022 embedded metadata, if present. */
  embeddedMetadata: { name: string; symbol: string; uri: string; updateAuthority: string | null } | null;
};

export type MetadataData = {
  source: "metaplex" | "token-2022" | "dexscreener" | "token-contract";
  name: string;
  symbol: string;
  uri: string | null;
  updateAuthority: string | null;
  /** null when the source does not say. */
  isMutable: boolean | null;
};

export type Holder = {
  tokenAccount: string;
  owner: string | null;
  amount: number;
  pctOfSupply: number;
  /** Owner is a program-derived address (pool, vault, lock, bonding curve...), not a person's wallet. */
  programControlled: boolean;
  label: string | null;
};

export type HoldersData = {
  /** RPC returns at most the 20 largest token accounts. */
  sampled: number;
  holders: Holder[];
  top10Pct: number;
  /** Top 10 excluding program-controlled accounts (pools, vaults, curves). */
  top10WalletsPct: number;
  largestWallet: Holder | null;
};

export type DeployerData = {
  /** The token's mint address (so findings can tell the mint keypair apart from wallets). */
  mint: string;
  address: string;
  /** Where the creator was read from. */
  source: "first-transaction" | "pump.fun-curve";
  /** The mint's creation (or earliest) transaction. For the pump.fun curve path: the creation, null when it could not be read. */
  creationSignature: string | null;
  /** Every signer of the creation transaction (the fee payer is first). Empty for the pump.fun curve path. */
  signers: string[];
  /** pump.fun bonding curve account, when that was the source. */
  curveAddress: string | null;
  createdAt: string | null;
  ageHours: number | null;
  /** True when the first transaction contains this mint's initializeMint instruction. */
  confirmedMintCreation: boolean;
  solBalance: number | null;
};

export type Pair = {
  dex: string;
  pairAddress: string;
  url: string;
  quoteSymbol: string;
  liquidityUsd: number | null;
  createdAt: string | null;
  /** The pool's other token (EVM reports only). */
  quoteAddress?: string;
};

export type LiquidityData = {
  totalLiquidityUsd: number;
  /** Number of pools found (the pairs list below keeps the 5 largest). */
  pairCount: number;
  /** Pools that report a USD liquidity figure and are counted in the total. */
  pricedPairCount: number;
  /** Pools left out because their price is far from the market. Missing in older reports. */
  mispricedPairCount?: number;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  earliestPairAt: string | null;
  pairs: Pair[];
  /** pump.fun bonding curve, when the token was launched there. */
  bondingCurve: CurveSummary | null;
};

/**
 * A pump.fun bonding curve as reported. `realSol` is set only for curves quoted in SOL;
 * curves quoted in another token (e.g. PUMP) report `quoteAmount` in `quoteSymbol` instead.
 */
export type CurveSummary = {
  address: string;
  realSol: number | null;
  quoteSymbol: string;
  quoteMint: string | null;
  quoteAmount: number | null;
  complete: boolean;
};

export type TradeWindow = { buys: number; sells: number; volumeUsd: number };

/** Trade counters reported by DexScreener, summed across the token's pools. */
export type TradesData = {
  /** Pools whose counters were summed (DexScreener lists up to 30). */
  pairsCounted: number;
  /** True when DexScreener's pool list was full, so the counters are minimums. Absent in older saved reports. */
  poolsListFull?: boolean;
  windows: { h24: TradeWindow; h6: TradeWindow; h1: TradeWindow };
  busiestPair: { dex: string; url: string };
};

/** Recent transactions that reference the mint account, read from the RPC. */
export type OnChainActivity = {
  /** Signatures read (newest first, at most ACTIVITY_SAMPLE). */
  sampled: number;
  /** True when the sample hit its limit, so counts are lower bounds. */
  capped: boolean;
  latestAt: string | null;
  latestSignature: string | null;
  inLastHour: number;
  inLast24h: number;
  /** Failed transactions within the sample. */
  failed: number;
  /** Hours between the newest and oldest signature in the sample. */
  sampleSpanHours: number | null;
};

export type ActivityData = {
  trades: TradesData | null;
  onChain: OnChainActivity | null;
  /** Why a part is missing, when it is. */
  notes: string[];
};

export type SummaryData = {
  text: string;
  model: string;
  /** Finding ids the summary was written from. */
  basedOn: string[];
};

export type Classification = {
  level: RiskLevel;
  label: string;
  /** Finding ids that drove the level. */
  drivers: string[];
  /** False when a section needed for a full picture could not be read. */
  complete: boolean;
  note: string;
};

/** A link the token's team registered on DexScreener (website, docs, socials). */
export type TokenLink = { kind: "website" | "docs" | "x" | "telegram" | "discord" | "other"; label: string; url: string };

export type InvestigationReport = {
  version: 1;
  mint: string;
  generatedAt: string;
  token: {
    name: string | null;
    symbol: string | null;
    /** Token logo URL listed on DexScreener (https only). Absent on older saved reports. */
    image?: string | null;
    /** Website, docs and social links from the token's DexScreener profile. Absent on older saved reports. */
    links?: TokenLink[];
    program: TokenProgram;
    decimals: number;
    supply: number;
  };
  sections: {
    contract: Section<MintData>;
    metadata: Section<MetadataData>;
    holders: Section<HoldersData>;
    liquidity: Section<LiquidityData>;
    deployer: Section<DeployerData>;
    activity: Section<ActivityData>;
  };
  findings: Finding[];
  classification: Classification;
  /** Plain-language summary of the findings, written by an AI model and checked against them. */
  summary: Section<SummaryData>;
  /** Distinct holders counted with Helius DAS (up to 3,000 accounts; more on an Advanced Investigation). Absent on older saved reports. */
  holderCount?: Section<{ count: number; lowerBound: boolean; source: string; countedAt: string }>;
  /** Present on an Advanced Investigation (paid): what it read beyond the basic report. */
  advanced?: {
    /** Every holder, counted with Helius DAS up to the page cap. */
    holderCount: Section<{ count: number; lowerBound: boolean; source: string; countedAt: string }>;
    /** Signature pages (1,000 each) the deployer search was allowed to walk. */
    deployerPages: number;
  };
  limitations: string[];
  disclaimer: string;
};
