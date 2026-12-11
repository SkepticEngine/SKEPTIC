/**
 * Which EVM token an input means: a bare 0x address (the chain is found on DexScreener) or a
 * token page link (DexScreener /base|bsc|ethereum/…, Basescan, BscScan, Etherscan).
 * Shared by the website and the Telegram bot.
 */
import { evmLink, isEvmAddress, type EvmChainId } from "../../chains";
import { chainsListing, tokenOfPair, type ChainMatch } from "./sources";

export type Resolved = {
  /** Tokens found: one means open it, several means let the person pick. */
  tokens: ChainMatch[];
  /** True when the chain came from the input itself (a link), not from DexScreener. */
  fromLink: boolean;
  /** The address asked about, when the input was a bare address. */
  address: string | null;
};

const bare = (chain: EvmChainId, address: string): ChainMatch => ({ chain, address, name: null, symbol: null, liquidityUsd: 0, image: null });

/** Null when the input is neither an EVM address nor an EVM token link. */
export async function resolveEvm(input: string): Promise<Resolved | null> {
  const v = input.trim();
  if (isEvmAddress(v)) {
    const address = v.toLowerCase();
    return { tokens: await chainsListing(address), fromLink: false, address };
  }
  const link = evmLink(v);
  if (!link) return null;
  if (link.via === "dexscreener") {
    // DexScreener opens both /<chain>/<pair> and /<chain>/<token>
    const viaPair = await tokenOfPair(link.chain, link.id);
    if (viaPair) return { tokens: [viaPair], fromLink: true, address: null };
    if (!isEvmAddress(link.id)) return { tokens: [], fromLink: true, address: null };
  }
  const listed = (await chainsListing(link.id).catch(() => [])).find((m) => m.chain === link.chain);
  return { tokens: [listed ?? bare(link.chain, link.id)], fromLink: true, address: null };
}
