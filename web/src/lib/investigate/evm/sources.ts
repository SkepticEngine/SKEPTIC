/**
 * Data sources for EVM tokens. Each call returns parsed data or throws an Error whose
 * message is safe to show: it never contains a URL, an API key or a response body.
 *
 *   GoPlus token security   free, no key (about 30 calls a minute): owner functions, taxes,
 *                           honeypot flags, top 10 holders, LP holders, creator.
 *   honeypot.is             free, no key: a real buy and sell simulated on a fork (Base,
 *                           BNB Chain, Ethereum; ./simulate does it on Polygon and PulseChain).
 *   PulseScan (Blockscout)  free, no key: PulseChain holders, verified code, creation (./blockscout).
 *   Etherscan API v2        ETHERSCAN_API_KEY (free: 3 calls/s, 100,000 a day). The free plan
 *                           covers contract source on every chain but the rest (contract
 *                           creation) on Ethereum only; Base and BNB Chain need a paid plan.
 *   Blockscout (Ethereum)   free, no key: contract creation when Etherscan cannot answer.
 *   Public JSON-RPC         publicnode.com by default (EVM_RPC_BASE / _BSC / _ETHEREUM /
 *                           _POLYGON / _PULSECHAIN to override): recent Transfer events,
 *                           block times, balances, contract reads, trade simulations.
 */
import { EVM_CHAINS, type EvmChainId } from "../../chains";

const TIMEOUT_MS = 15_000;

export class SourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceError";
  }
}

export async function getJson<T>(name: string, url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", ...init, headers: { accept: "application/json", ...init?.headers } });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new SourceError(`${name} ${timedOut ? "did not answer in time" : "could not be reached"}.`);
  }
  if (!res.ok) throw new SourceError(`${name} responded with HTTP ${res.status}.`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new SourceError(`${name} returned an answer that could not be read.`);
  }
}

/* ---------------- GoPlus ---------------- */

/** GoPlus allows about 30 calls a minute on the free plan: keep answers for 5 minutes. */
const GOPLUS_TTL_MS = 5 * 60_000;
const goPlusCache = new Map<string, { at: number; value: GoPlusToken }>();

export type GoPlusHolder = { address: string; tag?: string; is_contract?: number; balance?: string; percent?: string; is_locked?: number };

export type GoPlusToken = Partial<{
  token_name: string;
  token_symbol: string;
  total_supply: string;
  holder_count: string;
  is_open_source: string;
  is_proxy: string;
  is_mintable: string;
  owner_address: string;
  can_take_back_ownership: string;
  owner_change_balance: string;
  hidden_owner: string;
  selfdestruct: string;
  external_call: string;
  buy_tax: string;
  sell_tax: string;
  transfer_tax: string;
  cannot_buy: string;
  cannot_sell_all: string;
  slippage_modifiable: string;
  is_honeypot: string;
  transfer_pausable: string;
  is_blacklisted: string;
  is_whitelisted: string;
  is_anti_whale: string;
  anti_whale_modifiable: string;
  trading_cooldown: string;
  personal_slippage_modifiable: string;
  creator_address: string;
  creator_percent: string;
  honeypot_with_same_creator: string;
  holders: GoPlusHolder[];
  lp_holders: GoPlusHolder[];
  lp_holder_count: string;
  lp_total_supply: string;
  dex: { name?: string; liquidity_type?: string; pair?: string; liquidity?: string }[];
  is_in_cex: { listed?: string; cex_list?: string[] };
}>;

export async function goPlus(chain: EvmChainId, address: string, retry = true): Promise<GoPlusToken> {
  const hit = goPlusCache.get(`${chain}:${address}`);
  if (hit && Date.now() - hit.at < GOPLUS_TTL_MS) return hit.value;
  const body = await getJson<{ code?: number; message?: string; result?: Record<string, GoPlusToken> }>(
    "GoPlus",
    `https://api.gopluslabs.io/api/v1/token_security/${EVM_CHAINS[chain].chainId}?contract_addresses=${address}`,
  );
  if (body.code !== 1 && retry && /too many|limit/i.test(body.message ?? "")) {
    await new Promise((r) => setTimeout(r, 2_500));
    return goPlus(chain, address, false);
  }
  if (body.code !== 1) throw new SourceError(`GoPlus did not answer (${(body.message ?? "unknown reason").slice(0, 80)}).`);
  const token = body.result?.[address.toLowerCase()];
  if (!token || Object.keys(token).length === 0) throw new SourceError("GoPlus has no security data for this contract.");
  if (goPlusCache.size > 500) goPlusCache.delete(goPlusCache.keys().next().value as string);
  goPlusCache.set(`${chain}:${address}`, { at: Date.now(), value: token });
  return token;
}

/* ---------------- honeypot.is ---------------- */

export type HoneypotIs = {
  token?: { name?: string; symbol?: string; decimals?: number; totalHolders?: number };
  simulationSuccess?: boolean;
  simulationError?: string;
  honeypotResult?: { isHoneypot?: boolean; honeypotReason?: string };
  simulationResult?: { buyTax?: number; sellTax?: number; transferTax?: number };
  holderAnalysis?: { holders?: string; successful?: string; failed?: string };
  contractCode?: { openSource?: boolean; rootOpenSource?: boolean; isProxy?: boolean };
  pairAddress?: string;
};

export async function honeypotIs(chain: EvmChainId, address: string): Promise<HoneypotIs> {
  return getJson<HoneypotIs>("honeypot.is", `https://api.honeypot.is/v2/IsHoneypot?address=${address}&chainID=${EVM_CHAINS[chain].chainId}`);
}

/* ---------------- Etherscan v2 ---------------- */

const etherscanKey = () => process.env.ETHERSCAN_API_KEY?.trim() || null;
export const hasEtherscan = () => etherscanKey() !== null;

async function etherscan<T>(chain: EvmChainId, params: Record<string, string>): Promise<T> {
  const key = etherscanKey();
  if (!key) throw new SourceError("Etherscan is not configured (ETHERSCAN_API_KEY).");
  const q = new URLSearchParams({ chainid: String(EVM_CHAINS[chain].chainId), ...params, apikey: key });
  const body = await getJson<{ status?: string; message?: string; result?: unknown }>("Etherscan", `https://api.etherscan.io/v2/api?${q}`);
  if (body.status !== "1") {
    const text = typeof body.result === "string" ? body.result : (body.message ?? "");
    if (/free api access is not supported|upgrade your api plan/i.test(text))
      throw new SourceError(`Etherscan's free plan does not cover ${EVM_CHAINS[chain].name} for this request.`);
    if (/invalid api key|missing/i.test(text)) throw new SourceError("Etherscan rejected the API key.");
    if (/rate limit/i.test(text)) throw new SourceError("Etherscan rate-limited this request.");
    throw new SourceError(`Etherscan did not answer (${text.replace(/[^\w .,:-]/g, "").slice(0, 80) || "no reason given"}).`);
  }
  return body.result as T;
}

export type SourceCode = { verified: boolean; name: string | null; proxy: boolean; implementation: string | null };

export async function etherscanSource(chain: EvmChainId, address: string): Promise<SourceCode> {
  const [r] = await etherscan<{ SourceCode?: string; ContractName?: string; Proxy?: string; Implementation?: string }[]>(chain, {
    module: "contract",
    action: "getsourcecode",
    address,
  });
  return {
    verified: !!r?.SourceCode,
    name: r?.ContractName || null,
    proxy: r?.Proxy === "1",
    implementation: r?.Implementation ? r.Implementation.toLowerCase() : null,
  };
}

export type Creation = { creator: string; txHash: string; timestamp: number | null; blockNumber: number | null; source: "etherscan" | "blockscout" };

export async function etherscanCreation(chain: EvmChainId, address: string): Promise<Creation> {
  const [r] = await etherscan<{ contractCreator?: string; txHash?: string; timestamp?: string; blockNumber?: string }[]>(chain, {
    module: "contract",
    action: "getcontractcreation",
    contractaddresses: address,
  });
  if (!r?.contractCreator || !r.txHash) throw new SourceError("Etherscan returned no creation record.");
  return {
    creator: r.contractCreator.toLowerCase(),
    txHash: r.txHash,
    timestamp: r.timestamp ? Number(r.timestamp) : null,
    blockNumber: r.blockNumber ? Number(r.blockNumber) : null,
    source: "etherscan",
  };
}

/** Ethereum only: Blockscout's public API (no key). Base's Blockscout blocks server requests. */
export async function blockscoutCreation(chain: EvmChainId, address: string): Promise<Creation> {
  if (chain !== "ethereum") throw new SourceError(`No free source for the creation of a ${EVM_CHAINS[chain].name} contract.`);
  const body = await getJson<{ result?: { contractCreator?: string; txHash?: string; blockNumber?: string }[] }>(
    "Blockscout",
    `https://eth.blockscout.com/api?module=contract&action=getcontractcreation&contractaddresses=${address}`,
  );
  const r = body.result?.[0];
  if (!r?.contractCreator || !r.txHash) throw new SourceError("Blockscout returned no creation record.");
  return { creator: r.contractCreator.toLowerCase(), txHash: r.txHash, timestamp: null, blockNumber: r.blockNumber ? Number(r.blockNumber) : null, source: "blockscout" };
}

/* ---------------- JSON-RPC ---------------- */

const DEFAULT_RPC: Record<EvmChainId, string> = {
  base: "https://base-rpc.publicnode.com",
  bsc: "https://bsc-rpc.publicnode.com",
  ethereum: "https://ethereum-rpc.publicnode.com",
  polygon: "https://polygon-bor-rpc.publicnode.com",
  pulsechain: "https://pulsechain-rpc.publicnode.com",
  robinhood: "https://rpc.mainnet.chain.robinhood.com",
  elysium: "https://rpc.elysium.kinetiq.xyz",
};

/**
 * A wallet that delegates to a smart-account contract (EIP-7702): its code is only the
 * marker 0xef0100 and the delegate's address. It is still a person's wallet, not a contract.
 */
export const delegatedWallet = (code: string | null | undefined) => !!code && /^0xef0100[0-9a-f]{40}$/i.test(code);

const rpcUrl = (chain: EvmChainId) => process.env[`EVM_RPC_${chain.toUpperCase()}`]?.trim() || DEFAULT_RPC[chain];

export async function rpc<T>(chain: EvmChainId, method: string, params: unknown[]): Promise<T> {
  const ask = () =>
    getJson<{ result?: T; error?: { message?: string } }>(`${EVM_CHAINS[chain].name} node`, rpcUrl(chain), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
  // public nodes answer HTTP 429 when asked too fast: wait and ask again, twice at most
  let body: { result?: T; error?: { message?: string } } | undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      body = await ask();
      break;
    } catch (e) {
      if (attempt >= 2 || !(e instanceof SourceError) || !/HTTP 429/.test(e.message)) throw e;
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    }
  }
  if (body.error || body.result === undefined)
    throw new SourceError(`The ${EVM_CHAINS[chain].name} node refused the request (${(body.error?.message ?? "no result").replace(/https?:\/\/\S+/g, "").slice(0, 80)}).`);
  return body.result;
}

const hex = (n: number) => `0x${n.toString(16)}`;

export async function blockTime(chain: EvmChainId, block: number): Promise<number | null> {
  const b = await rpc<{ timestamp?: string } | null>(chain, "eth_getBlockByNumber", [hex(block), false]);
  return b?.timestamp ? parseInt(b.timestamp, 16) : null;
}

export async function nativeBalance(chain: EvmChainId, address: string): Promise<number> {
  const wei = await rpc<string>(chain, "eth_getBalance", [address, "latest"]);
  return Number(BigInt(wei) / BigInt("1000000000000")) / 1e6;
}

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

/** Transfer events of the token in the newest `blocks` blocks. */
export async function recentTransfers(chain: EvmChainId, address: string, blocks: number) {
  const latest = parseInt(await rpc<string>(chain, "eth_blockNumber", []), 16);
  const logs = await rpc<{ blockNumber: string; transactionHash: string }[]>(chain, "eth_getLogs", [
    { fromBlock: hex(latest - blocks + 1), toBlock: hex(latest), address, topics: [TRANSFER] },
  ]);
  const last = logs[logs.length - 1];
  const lastBlock = last ? parseInt(last.blockNumber, 16) : null;
  const at = lastBlock !== null ? await blockTime(chain, lastBlock).catch(() => null) : null;
  return { latestBlock: latest, count: logs.length, latestTx: last?.transactionHash ?? null, latestAt: at };
}

/* ---------------- DexScreener: which chains list an address ---------------- */

type DexPairLite = {
  chainId: string;
  pairAddress: string;
  baseToken: { address: string; name?: string; symbol?: string };
  quoteToken: { address: string; symbol?: string };
  liquidity?: { usd?: number };
  info?: { imageUrl?: string };
};

export type ChainMatch = { chain: EvmChainId; address: string; name: string | null; symbol: string | null; liquidityUsd: number; image: string | null };

const QUOTES = new Set([
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  "0xdac17f958d2ee523a2206206994597c13d831ec7",
  "0x4200000000000000000000000000000000000006",
  "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c",
  "0x55d398326f99059ff775485246999027b3197955",
  "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
  "0xe9e7cea3dedca5984780bafc599bd69add087d56",
  // Polygon: WPOL, USDC, USDC.e, USDT, WETH
  "0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270",
  "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
  "0x2791bca1f2de4661ed88a30c99a7a9449aa84174",
  "0xc2132d05d31c914a87c6611c10748aeb04b58e8f",
  "0x7ceb23fd6bc0add59e62ac25578270cff1b9f619",
  // PulseChain: WPLS, PLSX, and the bridged DAI, USDC, USDT, WETH ("from Ethereum")
  "0xa1077a294dde1b09bb078844df40758a5d0f9a27",
  "0x95b303987a60c71504d99aa1b13b4da07b0790ab",
  "0xefd766ccb38eaf1dfd701853bfce31359239f305",
  "0x15d38573d2feeb82e7ad5187ab8c1d52810b1f07",
  "0x0cb6f5a34ad42ec934882a05265a7d5f59b51a2f",
  "0x02dcdd04e3f455d838cd1249292c58f3b79e3c3c",
  // Robinhood Chain: WETH, USDG; Elysium: WHYPE, USDC
  "0x0bd7d308f8e1639fab988df18a8011f41eacad73",
  "0x5fc5360d0400a0fd4f2af552add042d716f1d168",
  "0xba876237b0f021a6c6d852d6c26e107997cc5e81",
  "0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65",
  // the native coin itself, as Uniswap v4 pools list it
  "0x0000000000000000000000000000000000000000",
]);

const chainOf = (dexId: string) => (Object.keys(EVM_CHAINS) as EvmChainId[]).find((c) => EVM_CHAINS[c].dexscreener === dexId) ?? null;

function matchesFrom(pairs: DexPairLite[], tokenOf: (p: DexPairLite) => string): ChainMatch[] {
  const by = new Map<string, ChainMatch>();
  for (const p of pairs) {
    const chain = chainOf(p.chainId);
    if (!chain) continue;
    const address = tokenOf(p).toLowerCase();
    const side = p.baseToken.address.toLowerCase() === address ? p.baseToken : p.quoteToken;
    const key = `${chain}:${address}`;
    const m = by.get(key) ?? { chain, address, name: null, symbol: null, liquidityUsd: 0, image: null };
    m.liquidityUsd += p.liquidity?.usd ?? 0;
    m.name ??= (side as { name?: string }).name ?? null;
    m.symbol ??= side.symbol ?? null;
    m.image ??= p.info?.imageUrl?.startsWith("https://") ? p.info.imageUrl : null;
    by.set(key, m);
  }
  return [...by.values()].sort((a, b) => b.liquidityUsd - a.liquidityUsd);
}

/**
 * Chains where DexScreener lists a pool for this token address, most liquid first. Asked
 * chain by chain: the all-chain search stops at 30 pools, and a token copied to PulseChain
 * at its launch shares its address with the Ethereum original, whose pools would fill it.
 */
export async function chainsListing(address: string): Promise<ChainMatch[]> {
  const a = address.toLowerCase();
  const answers = await Promise.allSettled(
    (Object.keys(EVM_CHAINS) as EvmChainId[]).map((c) => getJson<DexPairLite[] | null>("DexScreener", `https://api.dexscreener.com/token-pairs/v1/${EVM_CHAINS[c].dexscreener}/${a}`)),
  );
  if (answers.every((r) => r.status === "rejected")) throw (answers[0] as PromiseRejectedResult).reason;
  const pairs = answers.flatMap((r) => (r.status === "fulfilled" && Array.isArray(r.value) ? r.value : []));
  return matchesFrom(
    pairs.filter((p) => p.baseToken.address.toLowerCase() === a || p.quoteToken.address.toLowerCase() === a),
    () => a,
  );
}

/** The token of a DexScreener pair (or pool id) on one chain; null when there is no such pair. */
export async function tokenOfPair(chain: EvmChainId, pair: string): Promise<ChainMatch | null> {
  const body = await getJson<{ pairs?: DexPairLite[] | null }>("DexScreener", `https://api.dexscreener.com/latest/dex/pairs/${EVM_CHAINS[chain].dexscreener}/${pair}`);
  const p = body.pairs?.[0];
  if (!p) return null;
  const base = p.baseToken.address.toLowerCase();
  const quote = p.quoteToken.address.toLowerCase();
  // in a pair against WETH, USDC, WBNB… the token is the other side
  const token = QUOTES.has(base) && !QUOTES.has(quote) ? quote : base;
  return matchesFrom([p], () => token)[0] ?? null;
}
