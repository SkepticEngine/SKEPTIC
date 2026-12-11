/**
 * EVM tokens whose minting, pausing or blacklisting powers exist on purpose, so the report
 * can say what a high level means for them:
 *
 *   ISSUER_TOKENS  regulated stablecoins: the issuer mints and redeems against deposits and
 *                  must be able to freeze funds on legal orders.
 *   BRIDGED_TOKENS copies of a token from another chain: the bridge mints a copy when the
 *                  original is locked on its home chain and burns it on the way back.
 *
 * The level is not lowered: the powers are real control over holders' tokens. Matched by
 * "<chain>:<address>" only, never by name or symbol, so a copycat called "USDT" gets no note.
 * Every entry's name() and symbol() were read from the chain on 2026-12-08.
 */
import type { EvmChainId } from "../../chains";

type Entry = { name: string; by: string };

export const ISSUER_TOKENS: Record<string, Entry> = {
  // Ethereum
  "ethereum:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": { name: "USDC", by: "Circle" },
  "ethereum:0x1abaea1f7c830bd89acc67ec4af516284b1bc33c": { name: "EURC", by: "Circle" },
  "ethereum:0xdac17f958d2ee523a2206206994597c13d831ec7": { name: "USDT", by: "Tether" },
  "ethereum:0x6c3ea9036406852006290770bedfcaba0e23a0e8": { name: "PYUSD", by: "Paxos for PayPal" },
  "ethereum:0xe343167631d89b6ffc58b88d6b7fb0228795491d": { name: "USDG", by: "Paxos" },
  "ethereum:0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d": { name: "USD1", by: "World Liberty Financial" },
  "ethereum:0xc5f0f7b66764f6ec8c8dff7ba683102295e16409": { name: "FDUSD", by: "First Digital" },
  // Base
  "base:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": { name: "USDC", by: "Circle" },
  "base:0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42": { name: "EURC", by: "Circle" },
  // BNB Chain
  "bsc:0x55d398326f99059ff775485246999027b3197955": { name: "Binance-Peg USDT", by: "Binance" },
  "bsc:0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": { name: "Binance-Peg USDC", by: "Binance" },
  "bsc:0xc5f0f7b66764f6ec8c8dff7ba683102295e16409": { name: "FDUSD", by: "First Digital" },
  "bsc:0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d": { name: "USD1", by: "World Liberty Financial" },
  // Polygon (native USDC, issued by Circle on Polygon)
  "polygon:0x3c499c542cef5e3811e1192ce70d8cc03d5c3359": { name: "USDC", by: "Circle" },
  // Robinhood Chain
  "robinhood:0x5fc5360d0400a0fd4f2af552add042d716f1d168": { name: "USDG", by: "Paxos" },
};

export const BRIDGED_TOKENS: Record<string, Entry> = {
  // Polygon: the Polygon PoS bridge mints these when the Ethereum token is locked
  "polygon:0x7ceb23fd6bc0add59e62ac25578270cff1b9f619": { name: "WETH", by: "the Polygon PoS bridge" },
  "polygon:0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6": { name: "WBTC", by: "the Polygon PoS bridge" },
  "polygon:0x53e0bca35ec356bd5dddfebbd1fc0fd03fabad39": { name: "LINK", by: "the Polygon PoS bridge" },
  "polygon:0xb33eaad8d922b1083446dc23f610c2567fb5180f": { name: "UNI", by: "the Polygon PoS bridge" },
  "polygon:0xd6df932a45c0f255f85145f286ea0b292b21c90b": { name: "AAVE", by: "the Polygon PoS bridge" },
  "polygon:0x8f3cf7ad23cd3cadbd9735aff958023239c6a063": { name: "DAI", by: "the Polygon PoS bridge" },
  "polygon:0x2791bca1f2de4661ed88a30c99a7a9449aa84174": { name: "USDC.e (bridged USDC)", by: "the Polygon PoS bridge" },
  "polygon:0xc2132d05d31c914a87c6611c10748aeb04b58e8f": { name: "USDT0", by: "the USDT0 network (LayerZero)" },
  // BNB Chain: Binance-Peg tokens are backed 1:1 by the original held by Binance
  "bsc:0x2170ed0880ac9a755fd29b2688956bd959f933f8": { name: "Binance-Peg ETH", by: "Binance" },
  "bsc:0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c": { name: "BTCB", by: "Binance" },
  "bsc:0xf8a0bf9cf54bb92f17374d9e9a321e6a111a51bd": { name: "Binance-Peg LINK", by: "Binance" },
  "bsc:0x2859e4544c4bb03966803b044a93563bd2d0dd4d": { name: "Binance-Peg SHIB", by: "Binance" },
  "bsc:0x1af3f329e8be154074d8769d1ffa4ee058b1dbc3": { name: "Binance-Peg DAI", by: "Binance" },
};

const key = (chain: EvmChainId, address: string) => `${chain}:${address.toLowerCase()}`;
export const issuerToken = (chain: EvmChainId, address: string) => ISSUER_TOKENS[key(chain, address)] ?? null;
export const bridgedToken = (chain: EvmChainId, address: string) => BRIDGED_TOKENS[key(chain, address)] ?? null;
