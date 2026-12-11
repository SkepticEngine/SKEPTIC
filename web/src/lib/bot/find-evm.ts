/**
 * EVM contract addresses (0x…) written in a message. Investigate takes a CA only, so token
 * page links (DexScreener, block explorers) are not read. Plain text only; the chain is
 * looked up later (../investigate/evm/resolve). Used by the Telegram and X bots only while
 * the `evm` feature is on.
 */
import type { Post } from "./find-mint";

const URL_IN_TEXT = /(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/\S*/gi;
const EVM_ADDRESS = /(?<![A-Za-z0-9])0x[0-9a-fA-F]{40}(?![A-Za-z0-9])/g;

/** Addresses for resolveEvm, in order and without repeats. */
export function evmCandidates(post: Post): string[] {
  return [...new Set((post.text.replace(URL_IN_TEXT, " ").match(EVM_ADDRESS) ?? []).map((a) => a.toLowerCase()))];
}

export const hasEvmInput = (post: Post) => evmCandidates(post).length > 0;
