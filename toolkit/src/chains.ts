/**
 * Chains SKEPTIC can investigate, with the ids people meet in links: the EIP-155 chain id,
 * DexScreener's path segment and the block explorer hosts.
 */

export const EVM_CHAIN_IDS = ["base", "bsc", "ethereum", "polygon", "pulsechain", "robinhood", "elysium"] as const;
export type EvmChainId = (typeof EVM_CHAIN_IDS)[number];
export type ChainId = "solana" | EvmChainId;

export type Chain = {
  id: ChainId;
  name: string;
  /** EIP-155 chain id; null for Solana. */
  chainId: number | null;
  /** Native coin. */
  native: string;
  /** Token standard as people call it on this chain. */
  standard: string;
  /** Path segment in dexscreener.com/<segment>/<address>. */
  dexscreener: string;
  /** Block explorer: the first host is the main one. */
  explorer: { name: string; hosts: string[] };
};

export const CHAINS: Record<ChainId, Chain> = {
  solana: {
    id: "solana",
    name: "Solana",
    chainId: null,
    native: "SOL",
    standard: "SPL",
    dexscreener: "solana",
    explorer: { name: "Solscan", hosts: ["solscan.io", "explorer.solana.com", "solana.fm"] },
  },
  base: {
    id: "base",
    name: "Base",
    chainId: 8453,
    native: "ETH",
    standard: "ERC-20",
    dexscreener: "base",
    explorer: { name: "Basescan", hosts: ["basescan.org"] },
  },
  bsc: {
    id: "bsc",
    name: "BNB Chain",
    chainId: 56,
    native: "BNB",
    standard: "BEP-20",
    dexscreener: "bsc",
    explorer: { name: "BscScan", hosts: ["bscscan.com"] },
  },
  ethereum: {
    id: "ethereum",
    name: "Ethereum",
    chainId: 1,
    native: "ETH",
    standard: "ERC-20",
    dexscreener: "ethereum",
    explorer: { name: "Etherscan", hosts: ["etherscan.io"] },
  },
  polygon: {
    id: "polygon",
    name: "Polygon",
    chainId: 137,
    native: "POL",
    standard: "ERC-20",
    dexscreener: "polygon",
    explorer: { name: "PolygonScan", hosts: ["polygonscan.com"] },
  },
  pulsechain: {
    id: "pulsechain",
    name: "PulseChain",
    chainId: 369,
    native: "PLS",
    standard: "PRC-20",
    dexscreener: "pulsechain",
    explorer: { name: "PulseScan", hosts: ["scan.pulsechain.com", "scan.mypinata.cloud", "otter.pulsechain.com", "scan.pulsechain.box"] },
  },
  robinhood: {
    id: "robinhood",
    name: "Robinhood Chain",
    chainId: 4663,
    native: "ETH",
    standard: "ERC-20",
    dexscreener: "robinhood",
    explorer: { name: "Blockscout", hosts: ["robinhoodchain.blockscout.com"] },
  },
  elysium: {
    id: "elysium",
    name: "Elysium",
    chainId: 99901,
    native: "HYPE",
    standard: "ERC-20",
    dexscreener: "elysium",
    explorer: { name: "Elysium Explorer", hosts: ["elysium.kinetiq.xyz"] },
  },
};

export const isEvmChain = (id: string): id is EvmChainId => (EVM_CHAIN_IDS as readonly string[]).includes(id);

/** The chain with this EIP-155 id, or null. */
export const chainByChainId = (chainId: number): Chain | null =>
  Object.values(CHAINS).find((c) => c.chainId === chainId) ?? null;
