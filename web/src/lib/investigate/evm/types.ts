/** Types of the EVM Investigate report (Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain, Elysium). Safe to import in the browser. */
import type { EvmChainId } from "../../chains";
import type {
  ActivityData,
  Classification,
  Finding,
  HoldersData,
  LiquidityData,
  MetadataData,
  Section,
  SummaryData,
  TokenLink,
} from "../types";

/** A yes/no read from a source; null when the source did not say. */
export type Flag = boolean | null;

/**
 * What the token-security service (GoPlus) and the sell simulation (honeypot.is) report; on
 * chains they do not cover, what SKEPTIC reads itself (verified ABI on the explorer, on-chain
 * reads, its own simulation), or null where nothing could be read.
 */
export type EvmContractData = {
  standard: string;
  decimals: number | null;
  totalSupply: number | null;
  /** Source code published and verified on the explorer. */
  verified: Flag;
  /** "pulsescan": the chain's explorer API, read by SKEPTIC; "sourcify": verified on Sourcify. */
  verifiedBy: "etherscan" | "goplus" | "pulsescan" | "sourcify" | null;
  contractName: string | null;
  proxy: { isProxy: Flag; implementation: string | null };
  owner: {
    /** null when the contract has no owner() the services could read. */
    address: string | null;
    /** Owner is the zero or a dead address (no one can call owner functions). */
    renounced: Flag;
    /** Ownership is hidden behind another variable or contract. */
    hidden: Flag;
    /** A renounced owner can be reclaimed. */
    canTakeBack: Flag;
  };
  /**
   * Who read the owner powers: GoPlus, SKEPTIC from the verified ABI ("code"), SKEPTIC from
   * the functions the deployed bytecode answers ("bytecode", matched by common signatures),
   * or nobody (null). Missing in older reports (GoPlus).
   */
  powersFrom?: "goplus" | "code" | "bytecode" | null;
  /** Where SKEPTIC read the code ("PulseScan", "Sourcify", "the deployed bytecode"). */
  codeSource?: string;
  /** Why the owner powers were not read, when powersFrom is null. */
  powersNote?: string | null;
  /** The contract gives powers to roles (grantRole), which may sit with any address. */
  roles?: boolean;
  /** Functions in the code. They matter while someone controls the contract. */
  powers: {
    mint: Flag;
    pause: Flag;
    blacklist: Flag;
    whitelist: Flag;
    /** Owner can change the buy / sell tax. */
    setTaxes: Flag;
    /** Owner can set a different tax per wallet. */
    personalTax: Flag;
    /** Owner can change any holder's balance. */
    changeBalance: Flag;
    antiWhaleModifiable: Flag;
    tradingCooldown: Flag;
    selfDestruct: Flag;
    externalCall: Flag;
  };
  trading: {
    /** GoPlus static check. */
    honeypot: Flag;
    cannotBuy: Flag;
    cannotSellAll: Flag;
    /** Percent (0–100), GoPlus. */
    buyTax: number | null;
    sellTax: number | null;
    transferTax: number | null;
    /** A real buy and sell simulated on a copy of the chain: by honeypot.is, or by SKEPTIC where honeypot.is does not cover the chain. */
    simulation: {
      /** Missing in older reports: honeypot.is. */
      by?: "honeypot.is" | "skeptic";
      ran: boolean;
      /** The simulated buy did not go through (SKEPTIC's simulation). */
      buyFailed?: Flag;
      isHoneypot: Flag;
      reason: string | null;
      buyTax: number | null;
      sellTax: number | null;
      transferTax: number | null;
      pair: string | null;
      /** Pool kind SKEPTIC traded in (v2 directly, v3 / v4 through Uniswap's router). */
      pool?: "v2" | "v3" | "v4";
      /** Percent a Uniswap v4 pool's hook kept, beyond the token's own tax (then buyTax / sellTax are the token's only). */
      hookFee?: { buy: number; sell: number };
      /** Holders whose sells honeypot.is tried, and how many failed. */
      holdersTried: number | null;
      holdersFailed: number | null;
    } | null;
  };
  /** Same creator made tokens GoPlus marks as honeypots. */
  creatorHoneypots: number | null;
  /** Centralised exchanges GoPlus lists the token on. */
  cex: string[];
  /** Which sources answered. */
  sources: { goplus: boolean; honeypotIs: boolean; etherscan: boolean; pulsescan?: boolean; simulation?: boolean };
  /** Why a source is missing, when it is. */
  notes: string[];
};

/** Who holds the pool's LP tokens (Uniswap v2-style pools only; v3/v4 positions are NFTs). */
export type EvmLpData = {
  pairs: number;
  /** LP tokens sent to a burn address, percent of LP supply. */
  burnedPct: number;
  /** LP tokens in a lock contract, percent. */
  lockedPct: number;
  /** LP tokens held by the token's own contract, percent. Missing in older reports. */
  tokenContractPct?: number;
  /** Share of the token's DEX liquidity in v2-style pools (GoPlus), percent; null when unknown. */
  v2SharePct?: number | null;
  /** Set when only the main pool's LP holders were read (PulseChain): its share of the token's DEX liquidity, percent. */
  mainPoolSharePct?: number | null;
  /** The largest LP holder that is neither burned nor locked. */
  topUnlocked: { address: string; pct: number; isContract: boolean } | null;
  lpHolderCount: number | null;
};

export type EvmLiquidityData = LiquidityData & { lp: EvmLpData | null };

export type EvmDeployerData = {
  address: string | null;
  creationTx: string | null;
  createdAt: string | null;
  ageHours: number | null;
  /** "first-mint": the sender of the token's first Transfer, read from a public node (Elysium). */
  source: "etherscan" | "blockscout" | "pulsescan" | "goplus" | "first-mint" | null;
  /** Created on Ethereum before PulseChain launched and copied over with its balances (PulseChain only). */
  copiedAtFork?: boolean;
  /** Share of supply the creator still holds (percent), GoPlus. */
  creatorPct: number | null;
  /** Creator's native coin balance (ETH, BNB, POL, PLS, HYPE). */
  nativeBalance: number | null;
};

/** Transfer events of the token in the newest blocks, read from a public node. */
export type EvmTransfers = {
  blocks: number;
  /** Minutes the block range covers. */
  spanMinutes: number;
  count: number;
  latestTx: string | null;
  latestAt: string | null;
};

export type EvmActivityData = ActivityData & { transfers: EvmTransfers | null };

export type EvmReport = {
  version: 1;
  chain: EvmChainId;
  /** Contract address, lowercase (named like the Solana report's mint so shared code reads it). */
  mint: string;
  /** "base:0x…": the key for allowances, history and links. */
  ref: string;
  generatedAt: string;
  token: {
    name: string | null;
    symbol: string | null;
    image?: string | null;
    links?: TokenLink[];
    standard: string;
    decimals: number;
    supply: number;
  };
  sections: {
    contract: Section<EvmContractData>;
    metadata: Section<MetadataData>;
    holders: Section<HoldersData>;
    liquidity: Section<EvmLiquidityData>;
    deployer: Section<EvmDeployerData>;
    activity: Section<EvmActivityData>;
  };
  findings: Finding[];
  classification: Classification;
  summary: Section<SummaryData>;
  holderCount?: Section<{ count: number; lowerBound: boolean; source: string; countedAt: string }>;
  /** Where the holder list comes from ("GoPlus", "PulseScan"). Missing in older reports: GoPlus. */
  holderSource?: string;
  limitations: string[];
  disclaimer: string;
};
