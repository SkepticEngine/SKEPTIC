/**
 * A buy and a sell simulated by SKEPTIC on a public node (eth_simulateV1), for chains that
 * honeypot.is does not cover (Polygon, PulseChain). Nothing is sent to the chain.
 *
 * A fresh wallet, given native coin in the simulation only, wraps it, buys the token straight
 * from a Uniswap v2-style pool against the wrapped native coin, then, one block later, sends
 * what it got back to the pool and takes the native coin out. Comparing what each step
 * should give with what arrived measures the buy and the sell tax; a step that reverts is a
 * buy or sell that does not go through. Pools of other kinds (v3, v4, stable pools) are not
 * simulated.
 */
import { EVM_CHAINS, type EvmChainId } from "../../chains";
import { getJson, rpc } from "./sources";

/** A made-up wallet with no code and no history on any chain. */
export const TRADER = "0x5ce97ade5ce97ade5ce97ade5ce97ade5ce97ade";

const SEL = {
  deposit: "0xd0e30db0",
  transfer: "0xa9059cbb",
  balanceOf: "0x70a08231",
  swap: "0x022c0d9f",
  getReserves: "0x0902f1ac",
  token0: "0x0dfe1681",
  token1: "0xd21220a7",
  getPair: "0xe6a43905",
};

/**
 * The main Uniswap v2-style factories, asked directly for the token's pool against the
 * wrapped native coin when DexScreener's list (at most 30 pools) does not show one; for a
 * widely paired token such as a stablecoin the list fills up with other tokens' pools.
 */
const FACTORIES: Partial<Record<EvmChainId, string[]>> = {
  polygon: ["0x5757371414417b8c6caad45baef941abc7d3ab32"], // QuickSwap v2
  pulsechain: ["0x29ea7545def87022badc76323f373ea1e707c523", "0x1715a3e4a142d8b698131108995174f37aeba10d"], // PulseX v2, v1
};

export const word = (v: bigint | string) => (typeof v === "bigint" ? v.toString(16) : v.replace(/^0x/, "").toLowerCase()).padStart(64, "0");
export const call = (to: string, data: string, value?: bigint) => ({ from: TRADER, to, input: data, ...(value ? { value: `0x${value.toString(16)}` } : {}) });
const balanceOf = (token: string, who: string) => call(token, SEL.balanceOf + word(who));
const transfer = (token: string, to: string, amount: bigint) => call(token, SEL.transfer + word(to) + word(amount));
const swap = (pair: string, out0: bigint, out1: bigint) => call(pair, SEL.swap + word(out0) + word(out1) + word(TRADER) + word(BigInt(128)) + word(BigInt(0)));

/** Uniswap v2 output for `amountIn`, with a 0.3% pool fee. */
function amountOut(amountIn: bigint, reserveIn: bigint, reserveOut: bigint): bigint {
  const inWithFee = amountIn * BigInt(997);
  return (inWithFee * reserveOut) / (reserveIn * BigInt(1000) + inWithFee);
}
/** Asks 1% less than the formula gives, so pools with a fee up to about 1.3% still accept it. */
const ask = (n: bigint) => (n * BigInt(99)) / BigInt(100);

export type SimCall = { status?: string; returnData?: string; error?: { message?: string } };
export type SimBlock = { calls?: SimCall[] };

export type TradeSimulation = {
  ran: boolean;
  /** The buy went through and the sell did not. */
  sellFailed: boolean | null;
  buyFailed: boolean | null;
  /** Percent. */
  buyTax: number | null;
  sellTax: number | null;
  pair: string | null;
  /** Why it did not run, or which step failed; neutral words only. */
  reason: string | null;
  /** The kind of pool traded in: a Uniswap v2-style pool directly, or v3 / v4 through Uniswap's router. */
  pool?: "v2" | "v3" | "v4";
  /**
   * Percent of the trade a Uniswap v4 pool's hook kept (a launchpad or pool fee), measured as
   * what the trade lost beyond the token's own tax. The taxes above are then the token's only.
   */
  hookFee?: { buy: number; sell: number };
};

export const notRun = (reason: string, pair: string | null = null): TradeSimulation => ({ ran: false, sellFailed: null, buyFailed: null, buyTax: null, sellTax: null, pair, reason });
export const uint = (hex: string | undefined, i = 0) => (hex && hex.length >= 2 + 64 * (i + 1) ? BigInt(`0x${hex.slice(2 + 64 * i, 2 + 64 * (i + 1))}`) : null);
export const ok = (c: SimCall | undefined) => c?.status === "0x1";
export const taxPct = (got: bigint, expected: bigint) => (expected > BigInt(0) ? Math.max(0, Math.round((1 - Number((got * BigInt(1_000_000)) / expected) / 1_000_000) * 10_000) / 100) : null);

export async function simulate(chain: EvmChainId, block: string, native: bigint, blocks: { calls: ReturnType<typeof call>[] }[]): Promise<SimBlock[]> {
  return rpc<SimBlock[]>(chain, "eth_simulateV1", [
    {
      blockStateCalls: blocks.map((b, i) => ({
        ...(i === 0 ? { stateOverrides: { [TRADER]: { balance: `0x${(native * BigInt(2)).toString(16)}` } } } : {}),
        calls: b.calls,
      })),
    },
    block,
  ]);
}

/**
 * Simulates a buy and a sell of `token` on the deepest of `pairs` that is a v2-style pool
 * against the chain's wrapped native coin. `pairs`: DexScreener pools, most liquid first.
 */
export async function simulateTrade(chain: EvmChainId, token: string, pairs: { pairAddress: string; quoteToken: { address: string } }[]): Promise<TradeSimulation> {
  const wnative = EVM_CHAINS[chain].wrappedNative;
  const against = (list: typeof pairs) => list.filter((p) => p.quoteToken.address.toLowerCase() === wnative && /^0x[0-9a-f]{40}$/i.test(p.pairAddress));
  const top = against(pairs).slice(0, 3);
  const first = await tryPairs(chain, token, top);
  if (first) return first;
  // the largest pools are often v3: look further down DexScreener's full list (up to 30 pools)
  const seen = new Set(top.map((p) => p.pairAddress.toLowerCase()));
  const all = await getJson<{ pairAddress: string; baseToken: { address: string }; quoteToken: { address: string } }[] | null>(
    "DexScreener",
    `https://api.dexscreener.com/token-pairs/v1/${EVM_CHAINS[chain].dexscreener}/${token}`,
  ).catch(() => null);
  const more = (all ?? [])
    .map((p) => ({ pairAddress: p.pairAddress, quoteToken: { address: p.baseToken.address.toLowerCase() === token ? p.quoteToken.address : p.baseToken.address } }))
    .filter((p) => !seen.has(p.pairAddress.toLowerCase()));
  const rest = against(more).slice(0, 4);
  const second = await tryPairs(chain, token, rest);
  if (second) return second;
  const fromFactory = await factoryPairs(chain, token, new Set([...seen, ...rest.map((p) => p.pairAddress.toLowerCase())]));
  const third = await tryPairs(chain, token, fromFactory);
  if (third) return third;
  return top.length || rest.length
    ? notRun("the pools against the wrapped native coin are not Uniswap v2-style pools (v3, v4 or others), which this simulation does not cover")
    : notRun(`no pool against ${EVM_CHAINS[chain].native} (wrapped) was found on DexScreener or at the main v2 exchange, so no trade was simulated`);
}

/** The token's pools against the wrapped native coin at the chain's main v2 factories, minus `seen`. */
async function factoryPairs(chain: EvmChainId, token: string, seen: Set<string>): Promise<{ pairAddress: string }[]> {
  const wnative = EVM_CHAINS[chain].wrappedNative;
  const found = await Promise.all(
    (FACTORIES[chain] ?? []).map((f) => rpc<string>(chain, "eth_call", [{ to: f, data: SEL.getPair + word(token) + word(wnative) }, "latest"]).catch(() => null)),
  );
  return found
    .map((r) => (r && r.length >= 66 ? `0x${r.slice(-40)}`.toLowerCase() : null))
    .filter((a): a is string => !!a && !/^0x0+$/.test(a) && !seen.has(a))
    .map((pairAddress) => ({ pairAddress }));
}

/** The simulation on the first of `candidates` that is a v2-style pool; null when none is. */
async function tryPairs(chain: EvmChainId, token: string, candidates: { pairAddress: string }[]): Promise<TradeSimulation | null> {
  for (const p of candidates) {
    const pair = p.pairAddress.toLowerCase();
    // a v2-style pool answers token0() and getReserves()
    const [t0, reserves] = await Promise.all([
      rpc<string>(chain, "eth_call", [{ to: pair, data: SEL.token0 }, "latest"]).catch(() => null),
      rpc<string>(chain, "eth_call", [{ to: pair, data: SEL.getReserves }, "latest"]).catch(() => null),
    ]);
    const r0 = uint(reserves ?? undefined, 0);
    const r1 = uint(reserves ?? undefined, 1);
    if (!t0 || t0.length < 66 || r0 === null || r1 === null || r0 === BigInt(0) || r1 === BigInt(0)) continue;
    const tokenIs0 = `0x${t0.slice(-40)}`.toLowerCase() === token;
    const [rToken, rNative] = tokenIs0 ? [r0, r1] : [r1, r0];
    return { ...(await runOn(chain, token, pair, tokenIs0, rToken, rNative)), pool: "v2" };
  }
  return null;
}

async function runOn(chain: EvmChainId, token: string, pair: string, tokenIs0: boolean, rToken: bigint, rNative: bigint): Promise<TradeSimulation> {
  const wnative = EVM_CHAINS[chain].wrappedNative;
  const block = await rpc<string>(chain, "eth_blockNumber", []);
  // a small trade: 0.1% of the pool's native side
  const native = rNative / BigInt(1000);
  if (native === BigInt(0)) return notRun("the pool holds too little to trade", pair);
  const expectedBuy = ask(amountOut(native, rNative, rToken));
  const buyOut: [bigint, bigint] = tokenIs0 ? [expectedBuy, BigInt(0)] : [BigInt(0), expectedBuy];
  const buy = [
    call(wnative, SEL.deposit, native),
    transfer(wnative, pair, native),
    swap(pair, ...buyOut),
    balanceOf(token, TRADER), // 3: tokens received
  ];

  // first run: buy, then (one block later) hand the tokens to the pool and read what arrived
  let first: SimBlock[];
  try {
    first = await simulate(chain, block, native, [{ calls: buy }, { calls: [] }]);
  } catch (e) {
    return notRun(`the ${EVM_CHAINS[chain].name} node did not run the simulation (${e instanceof Error ? e.message.replace(/\.$/, "") : "no answer"})`, pair);
  }
  const b = first[0]?.calls ?? [];
  if (!ok(b[0]) || !ok(b[1])) return notRun("the simulated wallet could not be funded", pair);
  if (!ok(b[2])) return { ran: true, buyFailed: true, sellFailed: null, buyTax: null, sellTax: null, pair, reason: "the pool would not hand out the token in a simulated buy" };
  const received = uint(b[3]?.returnData) ?? BigInt(0);
  if (received === BigInt(0)) return { ran: true, buyFailed: true, sellFailed: null, buyTax: 100, sellTax: null, pair, reason: "a simulated buy delivered no tokens to the buyer" };
  const buyTax = taxPct(received, expectedBuy);

  const sell = [
    transfer(token, pair, received), // 0: the sell, as a router does it
    balanceOf(token, pair), // 1
    call(pair, SEL.getReserves), // 2
  ];
  let second: SimBlock[];
  try {
    second = await simulate(chain, block, native, [{ calls: buy }, { calls: sell }]);
  } catch (e) {
    return notRun(`the ${EVM_CHAINS[chain].name} node did not run the simulation (${e instanceof Error ? e.message.replace(/\.$/, "") : "no answer"})`, pair);
  }
  const s = second[1]?.calls ?? [];
  if (!ok(s[0])) return { ran: true, buyFailed: false, sellFailed: true, buyTax, sellTax: null, pair, reason: "sending the bought tokens to the pool, which is what a sell does, was refused by the token contract" };
  const pairBal = uint(s[1]?.returnData);
  const rs0 = uint(s[2]?.returnData, 0);
  const rs1 = uint(s[2]?.returnData, 1);
  if (pairBal === null || rs0 === null || rs1 === null) return { ran: true, buyFailed: false, sellFailed: null, buyTax, sellTax: null, pair, reason: "the pool's balances could not be read after the sell" };
  const [rTok2, rNat2] = tokenIs0 ? [rs0, rs1] : [rs1, rs0];
  const arrived = pairBal > rTok2 ? pairBal - rTok2 : BigInt(0);
  const sellTax = taxPct(arrived, received);
  if (arrived === BigInt(0)) return { ran: true, buyFailed: false, sellFailed: true, buyTax, sellTax: 100, pair, reason: "none of the tokens sent to the pool arrived there" };

  // third run: the pool pays out the native coin for what arrived
  const nativeOut = ask(amountOut(arrived, rTok2, rNat2));
  const payOut: [bigint, bigint] = tokenIs0 ? [BigInt(0), nativeOut] : [nativeOut, BigInt(0)];
  let third: SimBlock[];
  try {
    third = await simulate(chain, block, native, [{ calls: buy }, { calls: [sell[0], swap(pair, ...payOut), balanceOf(wnative, TRADER)] }]);
  } catch (e) {
    return notRun(`the ${EVM_CHAINS[chain].name} node did not run the simulation (${e instanceof Error ? e.message.replace(/\.$/, "") : "no answer"})`, pair);
  }
  const t = third[1]?.calls ?? [];
  const back = uint(t[2]?.returnData) ?? BigInt(0);
  if (!ok(t[1]) || back === BigInt(0)) return { ran: true, buyFailed: false, sellFailed: true, buyTax, sellTax, pair, reason: "the pool would not pay out for the tokens in a simulated sell" };
  return { ran: true, buyFailed: false, sellFailed: false, buyTax, sellTax, pair, reason: null };
}
