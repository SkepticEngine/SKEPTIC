/**
 * EVM token inputs in a message: 0x addresses written in the text, and token page links
 * (DexScreener /base|bsc|ethereum/…, Basescan, BscScan, Etherscan). Plain text only; the
 * chain is looked up later (../investigate/evm/resolve). Used by the Telegram and X bots only
 * while the `evm` feature is on.
 */
import { evmLink } from "../chains";
import type { Post } from "./find-mint";

const URL_IN_TEXT = /(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/\S*/gi;
const EVM_ADDRESS = /(?<![A-Za-z0-9])0x[0-9a-fA-F]{40}(?![A-Za-z0-9])/g;

/** Inputs for resolveEvm, best first and without repeats: addresses in the text, then links. */
export function evmCandidates(post: Post): string[] {
  const addresses = (post.text.replace(URL_IN_TEXT, " ").match(EVM_ADDRESS) ?? []).map((a) => a.toLowerCase());
  const links = [...post.urls, ...(post.text.match(URL_IN_TEXT) ?? [])].filter((u) => evmLink(u) !== null);
  return [...new Set([...addresses, ...links])];
}

export const hasEvmInput = (post: Post) => evmCandidates(post).length > 0;
