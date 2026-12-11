/**
 * pump.fun bonding curve. Tokens launched on pump.fun trade against this curve
 * until it completes ("graduates") to a DEX pool. DexScreener lists the curve
 * without a liquidity figure, so we read the curve's reserve on-chain.
 * The curve account also records the token's creator.
 *
 * Account layout (verified on mainnet, 2026-11): 8-byte discriminator, then
 * virtualTokenReserves u64, virtualQuoteReserves u64, realTokenReserves u64,
 * realQuoteReserves u64, tokenTotalSupply u64, complete bool, creator pubkey (49..81),
 * two flag bytes, quote mint pubkey (83..115).
 *
 * The quote is SOL when the quote mint is all zeros (or absent on older, shorter
 * accounts). pump.fun also runs curves quoted in another token, such as PUMP: those
 * hold that token, not SOL, so the reserve is converted with the quote mint's own
 * decimals and never reported as SOL.
 */
import { PublicKey } from "@solana/web3.js";
import { rpc } from "./rpc";
import type { CurveSummary } from "./types";

/** Mints of known curve quote tokens, for a symbol when DexScreener lists none. */
const QUOTE_SYMBOL: Record<string, string> = { pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn: "PUMP" };

export const PUMP_PROGRAM = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");

export type BondingCurve = {
  address: string;
  /** SOL actually deposited in the curve by buyers. Null when the curve is quoted in another token. */
  realSol: number | null;
  /** The curve's quote token: null mint = SOL. `amount` is the deposited reserve in that token (null if its decimals could not be read). */
  quote: { mint: string | null; amount: number | null };
  complete: boolean;
  /** The creator the curve records, only when it is a wallet. Null otherwise: read the mint's first transaction instead. */
  creator: string | null;
};

/**
 * Many curves record a program address as "creator" (creator fee sharing, launch
 * platforms): it cannot sign and never created anything, so it is not the deployer.
 */
function walletOrNull(key: PublicKey): string | null {
  if (key.equals(PublicKey.default) || !PublicKey.isOnCurve(key.toBytes())) return null;
  return key.toBase58();
}

const decimalsCache = new Map<string, number>();

async function mintDecimals(mint: string): Promise<number | null> {
  const hit = decimalsCache.get(mint);
  if (hit !== undefined) return hit;
  try {
    const res = await rpc<{ value: null | { data: { parsed?: { info?: { decimals?: number } } } } }>("getAccountInfo", [
      mint,
      { encoding: "jsonParsed" },
    ]);
    const d = res.value?.data?.parsed?.info?.decimals;
    if (typeof d !== "number") return null;
    decimalsCache.set(mint, d);
    return d;
  } catch {
    return null;
  }
}

/**
 * Amounts of 1 or more keep 2 decimals; smaller ones keep 4 significant digits, so a curve
 * holding 0.00487 WBTC (hundreds of dollars) is not rounded down to 0.
 */
const roundAmount = (n: number) => (n >= 1 ? Math.round(n * 100) / 100 : Number(n.toPrecision(4)));

export function bondingCurveAddress(mint: string): string {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("bonding-curve"), new PublicKey(mint).toBuffer()],
    PUMP_PROGRAM,
  );
  return pda.toBase58();
}

/** Returns null when the token was not launched on pump.fun. */
export async function fetchBondingCurve(mint: string): Promise<BondingCurve | null> {
  const address = bondingCurveAddress(mint);
  const res = await rpc<{ value: null | { owner: string; data: [string, string] } }>("getAccountInfo", [
    address,
    { encoding: "base64" },
  ]);
  const acc = res.value;
  if (!acc || acc.owner !== PUMP_PROGRAM.toBase58()) return null;

  const b = Buffer.from(acc.data[0], "base64");
  if (b.length < 49) return null;
  const realQuoteRaw = Number(b.readBigUInt64LE(32));
  const creator = b.length >= 81 ? walletOrNull(new PublicKey(b.subarray(49, 81))) : null;
  const quoteKey = b.length >= 115 ? new PublicKey(b.subarray(83, 115)).toBase58() : null;
  const quoteMint = quoteKey && quoteKey !== PublicKey.default.toBase58() ? quoteKey : null;

  let quoteAmount: number | null = roundAmount(realQuoteRaw / 1e9);
  if (quoteMint) {
    const dec = await mintDecimals(quoteMint);
    quoteAmount = dec === null ? null : roundAmount(realQuoteRaw / 10 ** dec);
  }

  return {
    address,
    realSol: quoteMint ? null : quoteAmount,
    quote: { mint: quoteMint, amount: quoteAmount },
    complete: b[48] === 1,
    creator,
  };
}

/** The curve as reported, with the quote token's symbol (`listed`: the DexScreener pump.fun pair's quote symbol). */
export function curveSummary(curve: BondingCurve, listed?: string | null): CurveSummary {
  const m = curve.quote.mint;
  const quoteSymbol = m === null ? "SOL" : (QUOTE_SYMBOL[m] ?? (listed && !/^w?sol$/i.test(listed) ? listed : `${m.slice(0, 4)}…${m.slice(-4)}`));
  return { address: curve.address, realSol: curve.realSol, quoteSymbol, quoteMint: m, quoteAmount: curve.quote.amount, complete: curve.complete };
}
