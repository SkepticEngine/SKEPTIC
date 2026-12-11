/**
 * A buy and a sell simulated by SKEPTIC through Uniswap's Universal Router (2.1.2), for
 * Uniswap v3 and v4 pools, on chains whose pools are mostly not v2-style (Robinhood Chain,
 * Elysium). Nothing is sent to the chain: everything runs in eth_simulateV1 on a public node.
 *
 * The made-up wallet gets native coin in the simulation only and buys the token with it
 * (wrapping it first when the pool holds the wrapped coin). One block later it approves
 * Permit2 and sells everything it received. Taxes are read from balances: the buy tax
 * compares what the buyer received with what left the pool (the v4 PoolManager, or the v3
 * pool); the sell tax compares what arrived there with what the seller sent. A v4 hook runs
 * as it would for a real trader, so a hook that blocks sells blocks the simulated sell too.
 *
 * When a sell does not go through, a plain transfer of the same tokens is simulated to say
 * why in neutral words: the token refuses to move, or keeps part of every transfer (which
 * Uniswap v3 and v4 pools do not accept on a sell), or the pool itself refused.
 */
import { EVM_CHAINS, type EvmChainId } from "../../chains";
import { getJson, rpc } from "./sources";
import { call, notRun, ok, simulate, taxPct, TRADER, uint, word, type SimBlock, type TradeSimulation } from "./simulate";

const NATIVE = "0x0000000000000000000000000000000000000000";
/** Universal Router's stand-ins: the caller, and the router itself. */
const MSG_SENDER = "0x0000000000000000000000000000000000000001";
const ADDRESS_THIS = "0x0000000000000000000000000000000000000002";
/** Where the diagnostic transfer goes: a made-up wallet, never a pool. */
const ELSEWHERE = "0x5ce97ade00000000000000000000000000005ce9";

const SEL = {
  execute: "0x3593564c", // execute(bytes,bytes[],uint256)
  approve: "0x095ea7b3", // approve(address,uint256)
  permit2Approve: "0x87517c45", // approve(address,address,uint160,uint48)
  transfer: "0xa9059cbb",
  balanceOf: "0x70a08231",
  deposit: "0xd0e30db0",
  poolKeys: "0x86b6be7d", // poolKeys(bytes25)
  fee: "0xddca3f43",
  token0: "0x0dfe1681",
  token1: "0xd21220a7",
};
/** keccak256("Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)") */
const INITIALIZE = "0xdd466e674ea557f56295e2d0218a125ea4b4f0f6f3307b95f85e6110838d6438";

const CMD = { v3SwapExactIn: "00", wrapEth: "0b", v4Swap: "10" };
const ACTION = { swapExactInSingle: "06", settleAll: "0c", takeAll: "0f" };

const MAX256 = (BigInt(1) << BigInt(256)) - BigInt(1);
const MAX160 = (BigInt(1) << BigInt(160)) - BigInt(1);
const MAX48 = (BigInt(1) << BigInt(48)) - BigInt(1);

/* ---------------- ABI encoding (only what the router needs) ---------------- */

type Part = { s: string } | { d: string };
const hex = (h: string) => h.replace(/^0x/, "").toLowerCase();
const words = (n: number) => n * 64;
/** `bytes` as a tail: length, then the data padded to whole words. */
const bytesTail = (data: string) => {
  const h = hex(data);
  return word(BigInt(h.length / 2)) + h.padEnd(Math.ceil(h.length / 64) * 64, "0");
};
/** Head and tail of a list of values (a call's arguments, or a tuple). */
function encode(parts: Part[]): string {
  let head = "";
  let tail = "";
  const headSize = parts.reduce((n, p) => n + ("s" in p ? p.s.length : words(1)), 0) / 2;
  for (const p of parts) {
    if ("s" in p) head += p.s;
    else {
      head += word(BigInt(headSize + tail.length / 2));
      tail += p.d;
    }
  }
  return head + tail;
}
/** `bytes[]` as a tail. */
function bytesArrayTail(items: string[]): string {
  const tails = items.map(bytesTail);
  let offsets = "";
  let at = items.length * 32;
  for (const t of tails) {
    offsets += word(BigInt(at));
    at += t.length / 2;
  }
  return word(BigInt(items.length)) + offsets + tails.join("");
}
const addr = (a: string) => ({ s: word(a) });
const num = (n: bigint) => ({ s: word(n) });

function execute(commands: string, inputs: string[]): string {
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  return SEL.execute + encode([{ d: bytesTail(commands) }, { d: bytesArrayTail(inputs) }, num(deadline)]);
}

export type PoolKey = { currency0: string; currency1: string; fee: bigint; tickSpacing: bigint; hooks: string };

/** V4_SWAP input: one exact-in single-pool swap, pay everything owed, take everything due. */
function v4SwapInput(key: PoolKey, zeroForOne: boolean, amountIn: bigint, payIn: string, takeOut: string, minOut: bigint): string {
  const keyWords = word(key.currency0) + word(key.currency1) + word(key.fee) + word(key.tickSpacing) + word(key.hooks);
  // abi.encode(ExactInputSingleParams) as the router 2.1.2 reads it: poolKey, zeroForOne,
  // amountIn, amountOutMinimum, minHopPriceX36 (0: no per-hop limit), hookData
  const swap = encode([{ d: encode([{ s: keyWords }, num(zeroForOne ? BigInt(1) : BigInt(0)), num(amountIn), num(BigInt(0)), num(BigInt(0)), { d: bytesTail("") }]) }]);
  const settle = encode([addr(payIn), num(amountIn)]);
  const take = encode([addr(takeOut), num(minOut)]);
  return encode([{ d: bytesTail(ACTION.swapExactInSingle + ACTION.settleAll + ACTION.takeAll) }, { d: bytesArrayTail([swap, settle, take]) }]);
}

/** V3_SWAP_EXACT_IN input (router 2.1.2): recipient, amountIn, amountOutMin, path, payerIsUser, minHopPriceX36 (empty). */
function v3SwapInput(recipient: string, amountIn: bigint, minOut: bigint, path: string, payerIsUser: boolean): string {
  return encode([addr(recipient), num(amountIn), num(minOut), { d: bytesTail(path) }, num(payerIsUser ? BigInt(1) : BigInt(0)), { d: word(BigInt(0)) }]);
}
const v3Path = (a: string, fee: bigint, b: string) => hex(a) + fee.toString(16).padStart(6, "0") + hex(b);

/* ---------------- pools ---------------- */

export type DsPool = {
  pairAddress: string;
  dexId?: string;
  labels?: string[];
  pairCreatedAt?: number;
  baseToken: { address: string };
  quoteToken: { address: string };
  liquidity?: { usd?: number; quote?: number; base?: number };
};

type Candidate = { kind: "v3" | "v4"; id: string; quote: string; quoteAmount: number; createdAt: number | null };

/** Uniswap v3 and v4 pools of the token against the native coin or its wrapped form, deepest first. */
export function routerCandidates(chain: EvmChainId, token: string, pools: DsPool[]): Candidate[] {
  const wnative = EVM_CHAINS[chain].wrappedNative;
  const out: Candidate[] = [];
  for (const p of [...pools].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))) {
    if ((p.dexId ?? "").toLowerCase() !== "uniswap") continue;
    const base = p.baseToken.address.toLowerCase();
    const quote = p.quoteToken.address.toLowerCase();
    const tokenIsBase = base === token;
    const other = tokenIsBase ? quote : base;
    if (other !== wnative && other !== NATIVE) continue;
    const isV4 = /^0x[0-9a-f]{64}$/i.test(p.pairAddress) || (p.labels ?? []).includes("v4");
    const isV3 = !isV4 && (p.labels ?? []).includes("v3") && /^0x[0-9a-f]{40}$/i.test(p.pairAddress);
    if (!isV4 && !isV3) continue;
    if (isV3 && other === NATIVE) continue;
    // the native side's size, in whole coins
    const quoteAmount = (tokenIsBase ? p.liquidity?.quote : p.liquidity?.base) ?? 0;
    if (!(quoteAmount > 0)) continue;
    out.push({ kind: isV4 ? "v4" : "v3", id: p.pairAddress.toLowerCase(), quote: other, quoteAmount, createdAt: p.pairCreatedAt ?? null });
  }
  return out;
}

const keyCache = new Map<string, PoolKey | null>();

/** A v4 pool's key: from the PositionManager, else from the pool's Initialize event. */
export async function v4PoolKey(chain: EvmChainId, poolId: string, createdAt: number | null): Promise<PoolKey | null> {
  const cacheKey = `${chain}:${poolId}`;
  if (keyCache.has(cacheKey)) return keyCache.get(cacheKey)!;
  const uni = EVM_CHAINS[chain].uniswap!;
  const parse = (h: string | null, at = 0): PoolKey | null => {
    const w = (i: number) => (h && h.length >= 2 + 64 * (at + i + 1) ? h.slice(2 + 64 * (at + i), 2 + 64 * (at + i + 1)) : null);
    const c0 = w(0);
    const c1 = w(1);
    if (!c0 || !c1 || /^0+$/.test(c1)) return null;
    return { currency0: `0x${c0.slice(24)}`, currency1: `0x${c1.slice(24)}`, fee: BigInt(`0x${w(2)}`), tickSpacing: BigInt(`0x${w(3)}`), hooks: `0x${w(4)!.slice(24)}` };
  };
  // poolKeys(bytes25): the first 25 bytes of the pool id
  const r = await rpc<string>(chain, "eth_call", [{ to: uni.positionManager, data: SEL.poolKeys + hex(poolId).slice(0, 50).padEnd(64, "0") }, "latest"]).catch(() => null);
  let key = parse(r);
  if (!key) {
    // the pool's Initialize event; nodes cap the block range, so look around the pool's creation
    type Log = { data: string; topics: string[] };
    const latest = parseInt(await rpc<string>(chain, "eth_blockNumber", []), 16);
    const span = 9_000_000;
    let from = 0;
    if (createdAt) {
      const ago = Math.max(0, (Date.now() - createdAt) / 1000);
      from = Math.max(0, Math.floor(latest - ago / EVM_CHAINS[chain].blockSeconds - span / 2));
    }
    const logs = await rpc<Log[]>(chain, "eth_getLogs", [
      { address: uni.poolManager, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${Math.min(latest, from + span).toString(16)}`, topics: [INITIALIZE, poolId] },
    ]).catch(() => [] as Log[]);
    const l = logs[0];
    if (l && l.topics.length >= 4) {
      // currencies are indexed; data: fee, tickSpacing, hooks, sqrtPriceX96, tick
      key = parse(`0x${hex(l.topics[2])}${hex(l.topics[3])}${hex(l.data).slice(0, 64 * 3)}`);
    }
  }
  keyCache.set(cacheKey, key);
  return key;
}

/* ---------------- the simulation ---------------- */

/**
 * Simulates a buy and a sell of `token` in its deepest Uniswap v3 or v4 pool against the
 * native coin (or its wrapped form). Null when the chain has no Uniswap router configured or
 * the token has no such pool, so the caller can say why.
 */
export async function simulateRouterTrade(chain: EvmChainId, token: string, pools?: DsPool[]): Promise<TradeSimulation | null> {
  const cfg = EVM_CHAINS[chain];
  if (!cfg.uniswap) return null;
  const list =
    pools ??
    (await getJson<DsPool[] | null>("DexScreener", `https://api.dexscreener.com/token-pairs/v1/${cfg.dexscreener}/${token}`).catch(() => null)) ??
    [];
  for (const c of routerCandidates(chain, token, list).slice(0, 3)) {
    const r = c.kind === "v4" ? await onV4(chain, token, c) : await onV3(chain, token, c);
    if (r) return r;
  }
  return null;
}

/** The trade size: 0.1% of the pool's native side, in wei (18 decimals). */
const tradeSize = (c: Candidate) => BigInt(Math.max(1, Math.floor(c.quoteAmount * 1e12))) * BigInt(1000);

async function onV4(chain: EvmChainId, token: string, c: Candidate): Promise<TradeSimulation | null> {
  const key = await v4PoolKey(chain, c.id, c.createdAt);
  if (!key) return null;
  const c0 = key.currency0.toLowerCase();
  const c1 = key.currency1.toLowerCase();
  if (![c0, c1].includes(token) || ![c0, c1].includes(c.quote)) return null;
  const uni = EVM_CHAINS[chain].uniswap!;
  const amount = tradeSize(c);
  const buyInput = v4SwapInput(key, c0 === c.quote, amount, c.quote, token, BigInt(0));
  const r = await runTrade(chain, token, c, uni.poolManager, amount, (received) => v4SwapInput(key, c0 === token, received, token, c.quote, BigInt(1)), {
    buy: execute(CMD.v4Swap, [buyInput]),
    buyValue: c.quote === NATIVE,
    sellCommands: CMD.v4Swap,
  });
  // a pool with a hook: part of what the trade lost may be the hook's fee, not the token's tax
  if (r.ran && !/^0x0{40}$/.test(key.hooks) && ((r.buyTax ?? 0) > 0 || (r.sellTax ?? 0) > 0)) return splitHookFee(chain, token, r, amount);
  return r;
}

/**
 * Separates the token's own tax from the pool hook's fee. The token is moved on its own,
 * without a swap: out of the PoolManager (as a buy delivers it) and into it (as a sell does).
 * What the token keeps there is its tax; the rest of what the trade lost went to the hook.
 */
async function splitHookFee(chain: EvmChainId, token: string, r: TradeSimulation, native: bigint): Promise<TradeSimulation> {
  const pm = EVM_CHAINS[chain].uniswap!.poolManager;
  const probe = BigInt(10) ** BigInt(15);
  const from = (sender: string, to: string, data: string) => ({ from: sender, to, input: data });
  const bal = (who: string) => call(token, SEL.balanceOf + word(who));
  const block = await rpc<string>(chain, "eth_blockNumber", []).catch(() => null);
  if (!block) return r;
  try {
    // the PoolManager pays a small amount out to a wallet…
    const sim = await simulate(chain, block, native, [{ calls: [from(pm, token, SEL.transfer + word(ELSEWHERE) + word(probe)), bal(ELSEWHERE)] as ReturnType<typeof call>[] }]);
    const a = sim[0]?.calls ?? [];
    if (!ok(a[0])) return r;
    const got = uint(a[1]?.returnData);
    if (got === null || got === BigInt(0)) return r;
    // …and the wallet pays back exactly what arrived
    const back = await simulate(chain, block, native, [
      { calls: [from(pm, token, SEL.transfer + word(ELSEWHERE) + word(probe))] as ReturnType<typeof call>[] },
      { calls: [bal(pm), from(ELSEWHERE, token, SEL.transfer + word(pm) + word(got)), bal(pm)] as ReturnType<typeof call>[] },
    ]);
    const b = back[1]?.calls ?? [];
    const p0 = uint(b[0]?.returnData);
    const p1 = uint(b[2]?.returnData);
    if (!ok(b[1]) || p0 === null || p1 === null) return r;
    const tokenBuy = taxPct(got, probe) ?? 0;
    const tokenSell = taxPct(p1 > p0 ? p1 - p0 : BigInt(0), got) ?? 0;
    const hookBuy = Math.max(0, Math.round(((r.buyTax ?? 0) - tokenBuy) * 100) / 100);
    const hookSell = Math.max(0, Math.round(((r.sellTax ?? 0) - tokenSell) * 100) / 100);
    if (hookBuy < 0.5 && hookSell < 0.5) return r;
    return { ...r, buyTax: r.buyTax === null ? null : tokenBuy, sellTax: r.sellTax === null ? null : tokenSell, hookFee: { buy: hookBuy, sell: hookSell } };
  } catch {
    return r;
  }
}

async function onV3(chain: EvmChainId, token: string, c: Candidate): Promise<TradeSimulation | null> {
  const [t0, t1, fee] = await Promise.all(
    [SEL.token0, SEL.token1, SEL.fee].map((data) => rpc<string>(chain, "eth_call", [{ to: c.id, data }, "latest"]).catch(() => null)),
  );
  const a0 = t0 && t0.length >= 66 ? `0x${t0.slice(-40)}`.toLowerCase() : null;
  const a1 = t1 && t1.length >= 66 ? `0x${t1.slice(-40)}`.toLowerCase() : null;
  const f = uint(fee ?? undefined);
  if (!a0 || !a1 || f === null || ![a0, a1].includes(token) || ![a0, a1].includes(c.quote)) return null;
  const amount = tradeSize(c);
  // wrap the coin inside the router, then swap from the router's own balance
  const wrap = encode([addr(ADDRESS_THIS), num(amount)]);
  const buy = v3SwapInput(MSG_SENDER, amount, BigInt(0), v3Path(c.quote, f, token), false);
  return runTrade(chain, token, c, c.id, amount, (received) => v3SwapInput(MSG_SENDER, received, BigInt(1), v3Path(token, f, c.quote), true), {
    buy: execute(CMD.wrapEth + CMD.v3SwapExactIn, [wrap, buy]),
    buyValue: true,
    sellCommands: CMD.v3SwapExactIn,
  });
}

/**
 * Runs the buy, then the sell, in simulated blocks. `vault` is where the pool's tokens sit
 * (the v4 PoolManager or the v3 pool). `sellInput(received)` builds the router's sell input.
 */
async function runTrade(
  chain: EvmChainId,
  token: string,
  c: Candidate,
  vault: string,
  amount: bigint,
  sellInput: (received: bigint) => string,
  how: { buy: string; buyValue: boolean; sellCommands: string },
): Promise<TradeSimulation> {
  const uni = EVM_CHAINS[chain].uniswap!;
  const pool = c.kind;
  const bal = (who: string) => call(token, SEL.balanceOf + word(who));
  const permit = (t: string) => [call(t, SEL.approve + word(uni.permit2) + word(MAX256)), call(uni.permit2, SEL.permit2Approve + word(t) + word(uni.router) + word(MAX160) + word(MAX48))];
  // a pool of the wrapped coin: wrap it and let the router take it through Permit2
  const fund = how.buyValue ? [] : [call(c.quote, SEL.deposit, amount), ...permit(c.quote)];
  const buy = [...fund, bal(vault), call(uni.router, how.buy, how.buyValue ? amount : undefined), bal(vault), bal(TRADER)];
  const at = fund.length;
  const block = await rpc<string>(chain, "eth_blockNumber", []);
  const node = (e: unknown) => notRun(`the ${EVM_CHAINS[chain].name} node did not run the simulation (${e instanceof Error ? e.message.replace(/\.$/, "") : "no answer"})`, c.id);

  let first: SimBlock[];
  try {
    first = await simulate(chain, block, amount, [{ calls: buy }]);
  } catch (e) {
    return { ...node(e), pool };
  }
  const b = first[0]?.calls ?? [];
  if (fund.length && !fund.every((_, i) => ok(b[i]))) return { ...notRun("the simulated wallet could not be funded", c.id), pool };
  if (!ok(b[at + 1])) return { ran: true, buyFailed: true, sellFailed: null, buyTax: null, sellTax: null, pair: c.id, reason: "a simulated buy through Uniswap's router did not go through", pool };
  const before = uint(b[at]?.returnData) ?? BigInt(0);
  const after = uint(b[at + 2]?.returnData) ?? BigInt(0);
  const received = uint(b[at + 3]?.returnData) ?? BigInt(0);
  const left = before > after ? before - after : BigInt(0);
  // nothing left the pool: it holds (almost) none of the token, which is no tax
  if (left === BigInt(0)) return { ...notRun(`the pool holds almost none of the token (only ${EVM_CHAINS[chain].native}), so no buy could be simulated`, c.id), pool };
  if (received === BigInt(0)) return { ran: true, buyFailed: true, sellFailed: null, buyTax: 100, sellTax: null, pair: c.id, reason: "a simulated buy delivered no tokens to the buyer", pool };
  const buyTax = taxPct(received, left);

  const sell = [...permit(token), bal(vault), call(uni.router, execute(how.sellCommands, [sellInput(received)])), bal(vault)];
  let second: SimBlock[];
  try {
    second = await simulate(chain, block, amount, [{ calls: buy }, { calls: sell }]);
  } catch (e) {
    return { ...node(e), pool };
  }
  const s = second[1]?.calls ?? [];
  if (!ok(s[0]) || !ok(s[1])) return { ran: true, buyFailed: false, sellFailed: true, buyTax, sellTax: null, pair: c.id, reason: "the token contract refused the approval a sell through Uniswap's router needs", pool };
  if (ok(s[3])) {
    const v0 = uint(s[2]?.returnData) ?? BigInt(0);
    const v1 = uint(s[4]?.returnData) ?? BigInt(0);
    const arrived = v1 > v0 ? v1 - v0 : BigInt(0);
    return { ran: true, buyFailed: false, sellFailed: false, buyTax, sellTax: taxPct(arrived, received), pair: c.id, reason: null, pool };
  }

  // the sell did not go through: a plain transfer says why
  let third: SimBlock[] | null = null;
  try {
    third = await simulate(chain, block, amount, [{ calls: buy }, { calls: [call(token, SEL.transfer + word(ELSEWHERE) + word(received)), bal(ELSEWHERE)] }]);
  } catch {
    third = null;
  }
  const t = third?.[1]?.calls ?? [];
  const failed = (reason: string, sellTax: number | null = null): TradeSimulation => ({ ran: true, buyFailed: false, sellFailed: true, buyTax, sellTax, pair: c.id, reason, pool });
  if (third && !ok(t[0])) return failed("the token contract refused to move the bought tokens, which a sell needs");
  const moved = uint(t[1]?.returnData);
  const kept = moved !== null ? taxPct(moved, received) : null;
  if (kept !== null && kept > 0)
    return failed(`the token keeps ${kept}% of every transfer, and this Uniswap ${pool} pool does not accept a sell that arrives short`, kept);
  return failed(`a simulated sell through Uniswap's router did not go through (the ${pool === "v4" ? "pool or its hook" : "pool"} refused it)`);
}
