/**
 * Tokens whose minting, freezing or blacklisting powers exist on purpose.
 *
 *   issuer   regulated stablecoins: the issuer mints and redeems against deposits and must be
 *            able to freeze funds on legal orders.
 *   bridged  copies of a token from another chain: the bridge mints a copy when the original is
 *            locked on its home chain and burns it on the way back.
 *
 * SKEPTIC still reports these powers, because they are real control over holders' tokens. This
 * list only lets a report say why they are there.
 *
 * Matched by chain and contract address only, never by name or symbol: a copycat called "USDT"
 * is not on the list. Solana entries were checked on-chain on 2026-12-06, EVM entries on
 * 2026-12-08 (name, symbol and the authority that holds the powers).
 */
import type { ChainId } from "./chains.ts";

export type KnownToken = {
  chain: ChainId;
  address: string;
  kind: "issuer" | "bridged";
  name: string;
  /** Who holds the minting power: the issuer or the bridge. */
  by: string;
};

const issuer = (chain: ChainId, address: string, name: string, by: string): KnownToken => ({ chain, address, kind: "issuer", name, by });
const bridged = (chain: ChainId, address: string, name: string, by: string): KnownToken => ({ chain, address, kind: "bridged", name, by });

const POLYGON_POS = "the Polygon PoS bridge";

export const KNOWN_TOKENS: readonly KnownToken[] = [
  // Solana
  issuer("solana", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC", "Circle"),
  issuer("solana", "HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr", "EURC", "Circle"),
  issuer("solana", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT", "Tether"),
  issuer("solana", "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", "PYUSD", "Paxos for PayPal"),
  issuer("solana", "2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH", "USDG", "Paxos"),
  issuer("solana", "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB", "USD1", "World Liberty Financial"),
  // Ethereum
  issuer("ethereum", "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", "USDC", "Circle"),
  issuer("ethereum", "0x1abaea1f7c830bd89acc67ec4af516284b1bc33c", "EURC", "Circle"),
  issuer("ethereum", "0xdac17f958d2ee523a2206206994597c13d831ec7", "USDT", "Tether"),
  issuer("ethereum", "0x6c3ea9036406852006290770bedfcaba0e23a0e8", "PYUSD", "Paxos for PayPal"),
  issuer("ethereum", "0xe343167631d89b6ffc58b88d6b7fb0228795491d", "USDG", "Paxos"),
  issuer("ethereum", "0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d", "USD1", "World Liberty Financial"),
  issuer("ethereum", "0xc5f0f7b66764f6ec8c8dff7ba683102295e16409", "FDUSD", "First Digital"),
  // Base
  issuer("base", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", "USDC", "Circle"),
  issuer("base", "0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42", "EURC", "Circle"),
  // BNB Chain
  issuer("bsc", "0x55d398326f99059ff775485246999027b3197955", "Binance-Peg USDT", "Binance"),
  issuer("bsc", "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", "Binance-Peg USDC", "Binance"),
  issuer("bsc", "0xc5f0f7b66764f6ec8c8dff7ba683102295e16409", "FDUSD", "First Digital"),
  issuer("bsc", "0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d", "USD1", "World Liberty Financial"),
  bridged("bsc", "0x2170ed0880ac9a755fd29b2688956bd959f933f8", "Binance-Peg ETH", "Binance"),
  bridged("bsc", "0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c", "BTCB", "Binance"),
  bridged("bsc", "0xf8a0bf9cf54bb92f17374d9e9a321e6a111a51bd", "Binance-Peg LINK", "Binance"),
  bridged("bsc", "0x2859e4544c4bb03966803b044a93563bd2d0dd4d", "Binance-Peg SHIB", "Binance"),
  bridged("bsc", "0x1af3f329e8be154074d8769d1ffa4ee058b1dbc3", "Binance-Peg DAI", "Binance"),
  // Polygon (USDC here is Circle's native issue; USDC.e is the older bridged copy)
  issuer("polygon", "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359", "USDC", "Circle"),
  bridged("polygon", "0x7ceb23fd6bc0add59e62ac25578270cff1b9f619", "WETH", POLYGON_POS),
  bridged("polygon", "0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6", "WBTC", POLYGON_POS),
  bridged("polygon", "0x53e0bca35ec356bd5dddfebbd1fc0fd03fabad39", "LINK", POLYGON_POS),
  bridged("polygon", "0xb33eaad8d922b1083446dc23f610c2567fb5180f", "UNI", POLYGON_POS),
  bridged("polygon", "0xd6df932a45c0f255f85145f286ea0b292b21c90b", "AAVE", POLYGON_POS),
  bridged("polygon", "0x8f3cf7ad23cd3cadbd9735aff958023239c6a063", "DAI", POLYGON_POS),
  bridged("polygon", "0x2791bca1f2de4661ed88a30c99a7a9449aa84174", "USDC.e (bridged USDC)", POLYGON_POS),
  bridged("polygon", "0xc2132d05d31c914a87c6611c10748aeb04b58e8f", "USDT0", "the USDT0 network (LayerZero)"),
  // Robinhood Chain
  issuer("robinhood", "0x5fc5360d0400a0fd4f2af552add042d716f1d168", "USDG", "Paxos"),
];

/** EVM addresses compare in lowercase; Solana addresses are case-sensitive. */
const keyOf = (chain: ChainId, address: string) => `${chain}:${chain === "solana" ? address.trim() : address.trim().toLowerCase()}`;

const INDEX = new Map(KNOWN_TOKENS.map((t) => [keyOf(t.chain, t.address), t]));

/** The listed token at this address on this chain, or null. */
export const knownToken = (chain: ChainId, address: string): KnownToken | null => INDEX.get(keyOf(chain, address)) ?? null;

/** One sentence a report can show next to a high level for a listed token. */
export function knownTokenNote(t: KnownToken): string {
  return t.kind === "issuer"
    ? `Issuer-controlled stablecoin: ${t.name} by ${t.by}. Minting and freezing are part of how it is issued and redeemed, not a sign of fraud.`
    : `Bridged token: ${t.name}, minted by ${t.by}. The bridge mints and burns it by design, not as a sign of fraud.`;
}
