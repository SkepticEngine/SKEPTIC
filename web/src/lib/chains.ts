/**
 * Chains Investigate can read. Solana is the product's own chain; the EVM chains (Base,
 * BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain, Elysium) sit behind the `evm`
 * feature switch, which is off by default.
 *
 * A token is named by a "token ref": a Solana mint as it is ("So11…"), or
 * "<chain>:<address>" for an EVM token ("base:0x8335…"), with the address in lowercase.
 * The ref is the key for scan allowances, the public scan history and caches, so an EVM
 * token never clashes with a Solana mint and no database change is needed.
 *
 * Safe to import in the browser.
 */

export const EVM_CHAIN_IDS = ["base", "bsc", "ethereum", "polygon", "pulsechain", "robinhood", "elysium"] as const;
export type EvmChainId = (typeof EVM_CHAIN_IDS)[number];

export type EvmChain = {
  id: EvmChainId;
  name: string;
  /** EIP-155 chain id (Etherscan v2, GoPlus, honeypot.is). */
  chainId: number;
  /** Chain id in DexScreener URLs and API. */
  dexscreener: string;
  /** Network id on GeckoTerminal (price chart). */
  gecko: string;
  native: string;
  /** Token standard as people call it on this chain. */
  standard: string;
  /**
   * Block explorer. "etherscan" style: /token/<a>#balances, /address/<a>#code. "blockscout"
   * style: /token/<a>?tab=holders, /address/<a>?tab=contract. `hosts`: link hosts people
   * paste (the first is `url`'s).
   */
  explorer: { name: string; url: string; kind: "etherscan" | "blockscout"; hosts: string[] };
  /** Which outside security services cover the chain; what they do not cover is read by SKEPTIC itself or marked as not checked. */
  security: { goplus: boolean; honeypotIs: boolean };
  /** Free Blockscout API (v2) for holders, verified code and contract creation; null when there is none usable. */
  blockscoutApi: string | null;
  /**
   * No security service and no usable explorer API (Elysium): SKEPTIC reads the token from a
   * public node itself — holders replayed from Transfer logs, verified code from Sourcify, else
   * the function list in the deployed bytecode, creator from the first mint.
   */
  readsFromNode?: true;
  /**
   * Uniswap's Universal Router (2.1.2), Permit2 and v4 contracts, for simulating a trade in v3
   * and v4 pools (from developers.uniswap.org, v4 deployments). Absent: v2-style pools only.
   */
  uniswap?: { router: string; permit2: string; poolManager: string; positionManager: string };
  /** Wrapped native coin (for the trade simulation and pool pricing). */
  wrappedNative: string;
  /** Two colours for the small chain dot. */
  colors: [string, string];
  /** Rough seconds per block, to say how long a block range covers. */
  blockSeconds: number;
};

export const EVM_CHAINS: Record<EvmChainId, EvmChain> = {
  base: {
    id: "base",
    name: "Base",
    chainId: 8453,
    dexscreener: "base",
    gecko: "base",
    native: "ETH",
    standard: "ERC-20",
    explorer: { name: "Basescan", url: "https://basescan.org", kind: "etherscan", hosts: ["basescan.org"] },
    security: { goplus: true, honeypotIs: true },
    blockscoutApi: null,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    colors: ["#0052FF", "#3D7BFF"],
    blockSeconds: 2,
  },
  bsc: {
    id: "bsc",
    name: "BNB Chain",
    chainId: 56,
    dexscreener: "bsc",
    gecko: "bsc",
    native: "BNB",
    standard: "BEP-20",
    explorer: { name: "BscScan", url: "https://bscscan.com", kind: "etherscan", hosts: ["bscscan.com"] },
    security: { goplus: true, honeypotIs: true },
    blockscoutApi: null,
    wrappedNative: "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c",
    colors: ["#F0B90B", "#F8D12F"],
    blockSeconds: 0.75,
  },
  ethereum: {
    id: "ethereum",
    name: "Ethereum",
    chainId: 1,
    dexscreener: "ethereum",
    gecko: "eth",
    native: "ETH",
    standard: "ERC-20",
    explorer: { name: "Etherscan", url: "https://etherscan.io", kind: "etherscan", hosts: ["etherscan.io"] },
    security: { goplus: true, honeypotIs: true },
    blockscoutApi: null,
    wrappedNative: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
    colors: ["#627EEA", "#8FA4F0"],
    blockSeconds: 12,
  },
  polygon: {
    id: "polygon",
    name: "Polygon",
    chainId: 137,
    dexscreener: "polygon",
    gecko: "polygon_pos",
    native: "POL",
    standard: "ERC-20",
    explorer: { name: "PolygonScan", url: "https://polygonscan.com", kind: "etherscan", hosts: ["polygonscan.com"] },
    // honeypot.is does not cover Polygon: SKEPTIC simulates the trade itself on a public node
    security: { goplus: true, honeypotIs: false },
    // polygon.blockscout.com blocks server requests
    blockscoutApi: null,
    wrappedNative: "0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270",
    colors: ["#8247E5", "#A77CF0"],
    blockSeconds: 2,
  },
  pulsechain: {
    id: "pulsechain",
    name: "PulseChain",
    chainId: 369,
    dexscreener: "pulsechain",
    gecko: "pulsechain",
    native: "PLS",
    standard: "PRC-20",
    // scan.pulsechain.com is a page of links to this explorer, which is served from IPFS
    explorer: {
      name: "PulseScan",
      url: "https://scan.mypinata.cloud/ipfs/bafybeienxyoyrhn5tswclvd3gdjy5mtkkwmu37aqtml6onbf7xnb3o22pe/#",
      kind: "blockscout",
      hosts: ["scan.mypinata.cloud", "scan.pulsechain.com", "otter.pulsechain.com", "scan.pulsechain.box"],
    },
    // neither GoPlus nor honeypot.is covers PulseChain: owner powers are read from the
    // verified code on PulseScan, the trade is simulated on a public node
    security: { goplus: false, honeypotIs: false },
    blockscoutApi: "https://api.scan.pulsechain.com/api/v2",
    wrappedNative: "0xa1077a294dde1b09bb078844df40758a5d0f9a27",
    colors: ["#E81899", "#8000FF"],
    blockSeconds: 10,
  },
  robinhood: {
    id: "robinhood",
    name: "Robinhood Chain",
    chainId: 4663,
    dexscreener: "robinhood",
    gecko: "robinhood",
    native: "ETH",
    standard: "ERC-20",
    explorer: { name: "Blockscout", url: "https://robinhoodchain.blockscout.com", kind: "blockscout", hosts: ["robinhoodchain.blockscout.com"] },
    // GoPlus covers Robinhood Chain; honeypot.is does not, so SKEPTIC simulates the trade itself
    security: { goplus: true, honeypotIs: false },
    // the Blockscout explorer refuses server requests (bot check)
    blockscoutApi: null,
    wrappedNative: "0x0bd7d308f8e1639fab988df18a8011f41eacad73",
    uniswap: {
      router: "0x204faca1764b154221e35c0d20abb3c525710498",
      permit2: "0x000000000022d473030f116ddee9f6b43ac78ba3",
      poolManager: "0x8366a39cc670b4001a1121b8f6a443a643e40951",
      positionManager: "0x58daec3116aae6d93017baaea7749052e8a04fa7",
    },
    colors: ["#CCFF00", "#7FD400"],
    blockSeconds: 0.1,
  },
  elysium: {
    id: "elysium",
    name: "Elysium",
    chainId: 99901,
    dexscreener: "elysium",
    gecko: "elysium",
    native: "HYPE",
    standard: "ERC-20",
    explorer: { name: "Elysium Explorer", url: "https://elysium.kinetiq.xyz", kind: "blockscout", hosts: ["elysium.kinetiq.xyz"] },
    // neither GoPlus nor honeypot.is covers Elysium, and its explorer refuses server requests
    security: { goplus: false, honeypotIs: false },
    blockscoutApi: null,
    readsFromNode: true,
    wrappedNative: "0xba876237b0f021a6c6d852d6c26e107997cc5e81",
    uniswap: {
      router: "0xa13f7611115752deb2b13813bdde16a5073e4b45",
      permit2: "0x000000000022d473030f116ddee9f6b43ac78ba3",
      poolManager: "0xe2e105d3f7209a9da11f83ccf3e7398a753823f1",
      positionManager: "0x1d1c51b9d07fd27d36412a2b66cc23d19eb3e518",
    },
    colors: ["#50D2C1", "#1F8C7E"],
    blockSeconds: 0.11,
  },
};

/** "Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain or Elysium". */
export const evmChainNames = (conj: "or" | "and" = "or") => {
  const names = EVM_CHAIN_IDS.map((c) => EVM_CHAINS[c].name);
  return `${names.slice(0, -1).join(", ")} ${conj} ${names[names.length - 1]}`;
};

export const isEvmChain = (s: string | null | undefined): s is EvmChainId => !!s && (EVM_CHAIN_IDS as readonly string[]).includes(s);

const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
export const isEvmAddress = (v: string) => EVM_ADDRESS.test(v.trim());

/** Burn addresses: tokens sent here can never move again. */
export const BURN_ADDRESSES = new Set([
  "0x0000000000000000000000000000000000000000",
  "0x000000000000000000000000000000000000dead",
  "0xdead000000000000000042069420694206942069",
  // the burn address commonly used on PulseChain
  "0x0000000000000000000000000000000000000369",
]);

export type TokenRef = { chain: "solana"; mint: string } | { chain: EvmChainId; address: string };

export const evmRef = (chain: EvmChainId, address: string) => `${chain}:${address.toLowerCase()}`;

/** Reads a token ref ("So11…" or "base:0x…"). Null when it is neither. */
export function parseRef(ref: string): TokenRef | null {
  const m = /^([a-z]+):(0x[0-9a-fA-F]{40})$/.exec(ref.trim());
  if (m) return isEvmChain(m[1]) ? { chain: m[1], address: m[2].toLowerCase() } : null;
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(ref.trim()) ? { chain: "solana", mint: ref.trim() } : null;
}

/** The report page of a token ref: /app/investigate/<mint> or /app/investigate/<chain>/<address>. */
export function reportPath(ref: string): string {
  const r = parseRef(ref);
  if (r && r.chain !== "solana") return `/app/investigate/${r.chain}/${r.address}`;
  return `/app/investigate/${ref}`;
}

const ex = (c: EvmChainId) => EVM_CHAINS[c].explorer;
const bs = (c: EvmChainId) => ex(c).kind === "blockscout";

export const explorer = {
  token: (c: EvmChainId, a: string) => `${ex(c).url}/token/${a}`,
  holders: (c: EvmChainId, a: string) => `${ex(c).url}/token/${a}${bs(c) ? "?tab=holders" : "#balances"}`,
  address: (c: EvmChainId, a: string) => `${ex(c).url}/address/${a}`,
  code: (c: EvmChainId, a: string) => `${ex(c).url}/address/${a}${bs(c) ? "?tab=contract" : "#code"}`,
  readContract: (c: EvmChainId, a: string) => `${ex(c).url}/address/${a}${bs(c) ? "?tab=read_contract" : "#readContract"}`,
  tx: (c: EvmChainId, h: string) => `${ex(c).url}/tx/${h}`,
};

export const dexscreenerToken = (c: EvmChainId, a: string) => `https://dexscreener.com/${EVM_CHAINS[c].dexscreener}/${a}`;

/**
 * An EVM token page link: DexScreener (/<chain>/<token or pair>) or a chain's explorer
 * (/token/<address> or /address/<address>, also after a "#" as on PulseScan). `id` may be a
 * pair or pool on DexScreener; the server resolves it. Null for any other link.
 */
export function evmLink(raw: string): { chain: EvmChainId; id: string; via: "dexscreener" | "explorer" } | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.split("/").filter(Boolean);
  if (host === "dexscreener.com") {
    const chain = EVM_CHAIN_IDS.find((c) => EVM_CHAINS[c].dexscreener === path[0]?.toLowerCase());
    // a pair is 40 hex characters; a Uniswap v4 pool id is 64
    return chain && /^0x[0-9a-fA-F]{40}([0-9a-fA-F]{24})?$/.test(path[1] ?? "") ? { chain, id: path[1].toLowerCase(), via: "dexscreener" } : null;
  }
  const chain = EVM_CHAIN_IDS.find((c) => EVM_CHAINS[c].explorer.hosts.includes(host));
  if (!chain) return null;
  // the page path, or the one after "#" (explorers served from IPFS route there)
  const m = /\/(?:token|address)\/(0x[0-9a-fA-F]{40})(?![0-9a-fA-F])/.exec(`${url.pathname} ${url.hash.replace(/^#/, "")}`);
  return m ? { chain, id: m[1].toLowerCase(), via: "explorer" } : null;
}
