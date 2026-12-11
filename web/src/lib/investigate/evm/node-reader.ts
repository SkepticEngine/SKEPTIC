/**
 * Token facts read from a public node only, for chains with no security service and no
 * explorer API a server can use (Elysium: its explorer answers server requests with a bot
 * check). Same shapes as ./blockscout, so the report reads them the same way:
 *
 *   holders      every Transfer event of the token replayed into balances; the 20 largest
 *                are then read with balanceOf, which is what counts
 *   code         verified source and ABI from Sourcify when the contract is verified there;
 *                otherwise the functions the deployed bytecode answers, matched against a list
 *                of common owner-function signatures (names only: an unusual name is missed)
 *   creation     the first block where the contract has code (found by halving, the node keeps
 *                old state), then the token's first Transfer: block time and the account that
 *                sent that transaction
 *
 * Busy tokens have too many transfers to replay this way (the node returns at most 10,000
 * per answer): past 100,000 transfers or 12 seconds the holder list is not checked.
 *
 * Answers are kept for 5 minutes: a public node is asked as little as possible.
 */
import { EVM_CHAINS, type EvmChainId } from "../../chains";
import type { AbiItem, BsAddress, BsContract, BsHolder, BsToken } from "./blockscout";
import { delegatedWallet, getJson, rpc, SourceError } from "./sources";

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO = "0x0000000000000000000000000000000000000000";
/** More transfers than this are not replayed from a public node. */
const MAX_LOGS = 100_000;
const TTL_MS = 5 * 60_000;

const cache = new Map<string, { at: number; value: Promise<unknown> }>();
function cached<T>(key: string, make: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as Promise<T>;
  const value = make();
  cache.set(key, { at: Date.now(), value });
  // a failure is not kept
  value.catch(() => cache.delete(key));
  return value;
}

const call = (chain: EvmChainId, to: string, data: string) => rpc<string>(chain, "eth_call", [{ to, data }, "latest"]);
const big = (hex: string | null | undefined) => (hex && /^0x[0-9a-f]+$/i.test(hex) && hex.length > 2 ? BigInt(hex.slice(0, 66)) : null);

/** An ABI string return (name(), symbol()); also the old bytes32 form. */
function abiString(hex: string | null): string | null {
  if (!hex || hex.length < 66) return null;
  const h = hex.slice(2);
  try {
    if (h.length >= 192) {
      const len = Number(BigInt(`0x${h.slice(64, 128)}`));
      if (len > 0 && len < 200) return Buffer.from(h.slice(128, 128 + len * 2), "hex").toString("utf8").replace(/\0/g, "").trim() || null;
    }
    return Buffer.from(h.slice(0, 64), "hex").toString("utf8").replace(/\0/g, "").trim() || null;
  } catch {
    return null;
  }
}

type Log = { topics: string[]; data: string; blockNumber: string; transactionHash: string; logIndex: string };

/** Seconds the full replay may take before the holder list is given up as not checked. */
const REPLAY_BUDGET_MS = 12_000;
/** Ranges asked from the node at the same time. */
const PARALLEL = 6;
/** First block windows (about 7 hours on Elysium); a window the node refuses is split again. */
const WINDOW = 250_000;

const getLogs = (chain: EvmChainId, address: string, from: number, to: number) =>
  rpc<Log[]>(chain, "eth_getLogs", [{ address, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}`, topics: [TRANSFER] }]);

/** The block the contract was created in: the first block where it has code (the node keeps old state). */
export function creationBlock(chain: EvmChainId, address: string): Promise<number> {
  return cached(`born:${chain}:${address}`, async () => {
    let hi = parseInt(await rpc<string>(chain, "eth_blockNumber", []), 16);
    let lo = 0;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const code = await rpc<string>(chain, "eth_getCode", [address, `0x${mid.toString(16)}`]);
      if (code && code !== "0x") hi = mid;
      else lo = mid + 1;
    }
    return lo;
  });
}

/** The token's first Transfer (its first mint, usually in the creation transaction). */
export function firstTransfer(chain: EvmChainId, address: string): Promise<Log | null> {
  return cached(`first:${chain}:${address}`, async () => {
    const born = await creationBlock(chain, address);
    // widen the window until a transfer shows up (a token may be minted some time after creation)
    for (const width of [1_000, 100_000, 3_000_000]) {
      const logs = await getLogs(chain, address, born, born + width).catch(() => null);
      if (logs?.length) return logs.sort((a, b) => parseInt(a.blockNumber, 16) - parseInt(b.blockNumber, 16) || parseInt(a.logIndex, 16) - parseInt(b.logIndex, 16))[0];
    }
    return null;
  });
}

/**
 * Every Transfer of `address` since its creation, oldest first. A range the node refuses (it
 * caps an answer at 10,000 events) is split in two. Too many events, or too slow, ends the
 * replay with a reason: the holder list is then not checked rather than guessed.
 */
export function transferLogs(chain: EvmChainId, address: string): Promise<Log[]> {
  return cached(`logs:${chain}:${address}`, async () => {
    const [latestHex, born] = await Promise.all([rpc<string>(chain, "eth_blockNumber", []), creationBlock(chain, address).catch(() => 0)]);
    const latest = parseInt(latestHex, 16);
    const deadline = Date.now() + REPLAY_BUDGET_MS;
    const out: Log[] = [];
    const queue: [number, number][] = [];
    for (let from = born; from <= latest; from += WINDOW) queue.push([from, Math.min(latest, from + WINDOW - 1)]);
    const tooMany = () => new SourceError(`The token has more than ${MAX_LOGS.toLocaleString("en-US")} transfers, too many to replay from a public node.`);
    const tooSlow = () => new SourceError("The token has too many transfers to replay from a public node in time.");
    const worker = async () => {
      for (;;) {
        const range = queue.shift();
        if (!range) return;
        if (out.length > MAX_LOGS) throw tooMany();
        if (Date.now() > deadline) throw tooSlow();
        const [from, to] = range;
        try {
          out.push(...(await getLogs(chain, address, from, to)));
        } catch (e) {
          if (to <= from) throw e;
          const mid = Math.floor((from + to) / 2);
          queue.push([from, mid], [mid + 1, to]);
        }
      }
    };
    // a worker that finds the queue empty stops; restart them while splits add work
    while (queue.length) await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));
    if (out.length > MAX_LOGS) throw tooMany();
    return out.sort((a, b) => parseInt(a.blockNumber, 16) - parseInt(b.blockNumber, 16) || parseInt(a.logIndex, 16) - parseInt(b.logIndex, 16));
  });
}

/** Balances replayed from the Transfer events (ERC-20 transfers carry three topics). */
function replay(logs: Log[]): Map<string, bigint> {
  const bal = new Map<string, bigint>();
  for (const l of logs) {
    if (l.topics.length !== 3) continue;
    const from = `0x${l.topics[1].slice(-40)}`.toLowerCase();
    const to = `0x${l.topics[2].slice(-40)}`.toLowerCase();
    const v = big(l.data) ?? BigInt(0);
    if (from !== ZERO) bal.set(from, (bal.get(from) ?? BigInt(0)) - v);
    bal.set(to, (bal.get(to) ?? BigInt(0)) + v);
  }
  return bal;
}

export async function nodeToken(chain: EvmChainId, address: string): Promise<BsToken> {
  const [name, symbol, decimals, supply, logs] = await Promise.all([
    call(chain, address, "0x06fdde03").catch(() => null),
    call(chain, address, "0x95d89b41").catch(() => null),
    call(chain, address, "0x313ce567").catch(() => null),
    call(chain, address, "0x18160ddd").catch(() => null),
    transferLogs(chain, address).catch(() => null),
  ]);
  const d = big(decimals);
  const holders = logs ? [...replay(logs).entries()].filter(([a, v]) => a !== ZERO && v > BigInt(0)).length : null;
  return { name: abiString(name), symbol: abiString(symbol), decimals: d !== null && d <= BigInt(36) ? Number(d) : null, totalSupply: big(supply), holders: holders || null };
}

/** The largest holders: ranked from the replayed balances, then read with balanceOf (the 20 largest). */
export async function nodeHolders(chain: EvmChainId, address: string): Promise<BsHolder[]> {
  const logs = await transferLogs(chain, address);
  if (!logs.length) throw new SourceError(`No transfers of this token were found on ${EVM_CHAINS[chain].name}.`);
  const ranked = [...replay(logs).entries()]
    .filter(([a, v]) => a !== ZERO && v > BigInt(0))
    .sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : 0))
    .slice(0, 20);
  return Promise.all(
    ranked.map(async ([a, v]) => {
      const [now, code] = await Promise.all([
        call(chain, address, `0x70a08231${a.slice(2).padStart(64, "0")}`).catch(() => null),
        rpc<string>(chain, "eth_getCode", [a, "latest"]).catch(() => null),
      ]);
      return { address: a, isContract: !!code && code !== "0x" && !delegatedWallet(code), name: null, tags: [], value: big(now) ?? v };
    }),
  ).then((list) => list.sort((a, b) => (b.value > a.value ? 1 : b.value < a.value ? -1 : 0)));
}

/* ---------------- code ---------------- */

/** Common owner-function signatures (state-changing), by selector. */
const KNOWN: [string, string][] = [
  ["0x40c10f19", "mint(address,uint256)"],
  ["0xa0712d68", "mint(uint256)"],
  ["0x449a52f8", "mintTo(address,uint256)"],
  ["0xcc872b66", "issue(uint256)"],
  ["0x94d008ef", "mint(address,uint256,bytes)"],
  ["0x8456cb59", "pause()"],
  ["0x3f4ba83a", "unpause()"],
  ["0x16c38b3c", "setPaused(bool)"],
  ["0x1031e36e", "pauseTrading()"],
  ["0xc2e5ec04", "setTradingEnabled(bool)"],
  ["0x62a5af3b", "freeze()"],
  ["0xf9f92be4", "blacklist(address)"],
  ["0xf3290d75", "blacklistAddress(address)"],
  ["0x44337ea1", "addToBlacklist(address)"],
  ["0x9cfe42da", "addBlacklist(address)"],
  ["0x153b0d1e", "setBlacklist(address,bool)"],
  ["0xd01dd6d2", "setBlacklisted(address,bool)"],
  ["0x455a4396", "blacklistAddress(address,bool)"],
  ["0x9155e083", "updateBlacklist(address,bool)"],
  ["0x9c0db5f3", "setBots(address[],bool)"],
  ["0xd34628cc", "addBots(address[])"],
  ["0x00b8cf2a", "blockBots(address[])"],
  ["0x342aa8b5", "setBot(address,bool)"],
  ["0xca6507af", "setSniper(address,bool)"],
  ["0xe724529c", "freezeAccount(address,bool)"],
  ["0xf26c159f", "freezeAccount(address)"],
  ["0x053e89d7", "blockWallet(address)"],
  ["0xddee24a4", "blacklistMultiple(address[],bool)"],
  ["0xa0c20231", "setBlacklistMultiple(address[],bool)"],
  ["0x53d6fd59", "setWhitelist(address,bool)"],
  ["0xe43252d7", "addToWhitelist(address)"],
  ["0xc0246668", "excludeFromFees(address,bool)"],
  ["0x437823ec", "excludeFromFee(address)"],
  ["0xea2f0b37", "includeInFee(address)"],
  ["0xd63cad22", "setExcludeFromFees(address,bool)"],
  ["0xc492f046", "excludeMultipleAccountsFromFees(address[],bool)"],
  ["0x2e5bb6ff", "setTax(uint256)"],
  ["0xc647b20e", "setTaxes(uint256,uint256)"],
  ["0x0b78f9c0", "setFees(uint256,uint256)"],
  ["0x69fe0e2d", "setFee(uint256)"],
  ["0xdc1052e2", "setBuyTax(uint256)"],
  ["0x8cd09d50", "setSellTax(uint256)"],
  ["0x0cc835a3", "setBuyFee(uint256)"],
  ["0x8b4cee08", "setSellFee(uint256)"],
  ["0x6db79437", "updateFees(uint256,uint256)"],
  ["0x8095d564", "updateBuyFees(uint256,uint256,uint256)"],
  ["0xc17b5b8c", "updateSellFees(uint256,uint256,uint256)"],
  ["0x061c82d0", "setTaxFeePercent(uint256)"],
  ["0x1870517a", "setBuyTaxes(uint256,uint256,uint256)"],
  ["0x08733214", "setSellTaxes(uint256,uint256,uint256)"],
  ["0xcec10c11", "setFees(uint256,uint256,uint256)"],
  ["0xe9dae5ed", "setTaxes(uint256,uint256,uint256)"],
  ["0xec1f3f63", "reduceFee(uint256)"],
  ["0x5cb23e12", "setTaxRates(uint256,uint256)"],
  ["0x52f7c988", "setFee(uint256,uint256)"],
  ["0xec28438a", "setMaxTxAmount(uint256)"],
  ["0xea1644d5", "setMaxWalletSize(uint256)"],
  ["0x5d0044ca", "setMaxWallet(uint256)"],
  ["0x203e727e", "updateMaxTxnAmount(uint256)"],
  ["0xc18bc195", "updateMaxWalletAmount(uint256)"],
  ["0x1e293c10", "setMaxTransactionAmount(uint256)"],
  ["0x751039fc", "removeLimits()"],
  ["0xf53bc835", "setMaxBuy(uint256)"],
  ["0xef998cf0", "setMaxSell(uint256)"],
  ["0xc4590d3f", "setLimits(uint256,uint256)"],
  ["0x5932ead1", "setCooldownEnabled(bool)"],
  ["0x4fc3f41a", "setCooldown(uint256)"],
  ["0x2f2ff15d", "grantRole(bytes32,address)"],
  ["0xd547741f", "revokeRole(bytes32,address)"],
];

/** The 4-byte selectors a contract's dispatcher compares against (PUSH4 operands, skipping other push data). */
export function selectorsIn(bytecode: string): Set<string> {
  const h = bytecode.replace(/^0x/, "").toLowerCase();
  const out = new Set<string>();
  for (let i = 0; i < h.length; ) {
    const op = parseInt(h.slice(i, i + 2), 16);
    i += 2;
    if (op >= 0x60 && op <= 0x7f) {
      const n = op - 0x5f;
      if (op === 0x63) out.add(`0x${h.slice(i, i + 8)}`);
      i += n * 2;
    }
  }
  return out;
}

/** An ABI built from the known signatures the bytecode answers, for powersFromAbi. */
export function abiFromBytecode(bytecode: string): AbiItem[] {
  const sel = selectorsIn(bytecode);
  return KNOWN.filter(([s]) => sel.has(s)).map(([, sig]) => {
    const name = sig.slice(0, sig.indexOf("("));
    const types = sig.slice(sig.indexOf("(") + 1, -1).split(",").filter(Boolean);
    return { type: "function", name, stateMutability: "nonpayable", inputs: types.map((type) => ({ type })) };
  });
}

type Sourcify = { match?: string | null; abi?: AbiItem[]; sources?: Record<string, { content?: string }>; compilation?: { name?: string } };

/**
 * The contract's code: verified on Sourcify (verified: true), else what the bytecode shows
 * (verified: false, `fromBytecode`). `fromBytecode` is absent when no code could be read.
 */
export async function nodeContract(chain: EvmChainId, address: string): Promise<BsContract & { fromBytecode?: boolean; source_by?: "sourcify" | "bytecode" }> {
  return cached(`code:${chain}:${address}`, async () => {
    const s = await getJson<Sourcify>("Sourcify", `https://sourcify.dev/server/v2/contract/${EVM_CHAINS[chain].chainId}/${address}?fields=abi,sources,compilation`).catch(() => null);
    if (s?.match && Array.isArray(s.abi)) {
      const source = Object.values(s.sources ?? {})
        .map((f) => f.content ?? "")
        .join("\n");
      return { verified: true, name: s.compilation?.name ?? null, abi: s.abi, source, source_by: "sourcify" as const };
    }
    const code = await rpc<string>(chain, "eth_getCode", [address, "latest"]);
    if (!code || code === "0x") throw new SourceError("The contract has no code on this chain.");
    return { verified: false, name: null, abi: abiFromBytecode(code), source: "", fromBytecode: true, source_by: "bytecode" as const };
  });
}

/** Creator and creation transaction: whoever sent the transaction of the token's first Transfer. */
export async function nodeAddress(chain: EvmChainId, address: string): Promise<BsAddress> {
  const first = await firstTransfer(chain, address);
  if (!first) return { creator: null, creationTx: null, implementation: null, isContract: true };
  const tx = await rpc<{ from?: string } | null>(chain, "eth_getTransactionByHash", [first.transactionHash]).catch(() => null);
  return { creator: tx?.from?.toLowerCase() ?? null, creationTx: first.transactionHash, implementation: null, isContract: true };
}

export async function nodeTx(chain: EvmChainId, hash: string): Promise<{ timestamp: number | null; block: number | null }> {
  const r = await rpc<{ blockNumber?: string } | null>(chain, "eth_getTransactionReceipt", [hash]);
  const block = r?.blockNumber ? parseInt(r.blockNumber, 16) : null;
  if (block === null) return { timestamp: null, block: null };
  const b = await rpc<{ timestamp?: string } | null>(chain, "eth_getBlockByNumber", [`0x${block.toString(16)}`, false]);
  return { timestamp: b?.timestamp ? parseInt(b.timestamp, 16) : null, block };
}
