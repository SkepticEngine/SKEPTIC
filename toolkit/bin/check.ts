#!/usr/bin/env node
/**
 * Check an address or token link before you paste it anywhere.
 *
 *   node bin/check.ts 0xdAC17F958D2ee523a2206206994597C13D831ec7
 *   node bin/check.ts https://dexscreener.com/base/0x4ed4e862860bed51a9570b96d89af5e1b0efefed
 *
 * Prints what kind of address it is, whether its checksum holds, which chain a link points
 * to, and whether it is on SKEPTIC's list of issuer and bridged tokens. Runs offline.
 */
import { CHAINS, EVM_CHAIN_IDS, knownToken, knownTokenNote, parseAddress, parseTokenLink, toChecksumAddress, type ChainId } from "../src/index.ts";

export function describe(input: string): string[] {
  const out: string[] = [];
  const link = parseTokenLink(input);
  const parsed = parseAddress(link ? link.id : input);

  if (link) {
    out.push(`Link: ${CHAINS[link.chain].name}, via ${link.via === "dexscreener" ? "DexScreener" : CHAINS[link.chain].explorer.name}`);
    if (link.via === "dexscreener") out.push("Note: a DexScreener link can point to a pool rather than the token itself.");
  } else if (!parsed) {
    return [`Not a Solana or EVM address, and not a DexScreener or explorer link: ${input.trim()}`];
  }

  if (parsed?.kind === "solana") {
    out.push(`Solana address: ${parsed.address}`);
    out.push("Base58 has no checksum: compare every character with the source you copied it from.");
  } else if (parsed?.kind === "evm") {
    const checksummed = toChecksumAddress(parsed.address);
    out.push(`EVM address: ${checksummed}`);
    if (parsed.checksum === "invalid") out.push("WARNING: the mixed-case checksum does not match. The address may be mistyped or altered.");
    else if (parsed.checksum === "valid") out.push("Checksum: valid");
    else out.push("Checksum: not present (all one case), so typos cannot be detected");
  }

  // a bare EVM address could be on any chain: look on all of them
  const chains: ChainId[] = link ? [link.chain] : parsed?.kind === "solana" ? ["solana"] : [...EVM_CHAIN_IDS];
  const listed = parsed ? chains.map((c) => knownToken(c, parsed.address)).filter((t) => t !== null) : [];
  for (const t of listed) out.push(`${CHAINS[t.chain].name}: ${knownTokenNote(t)}`);
  if (parsed && listed.length === 0) out.push("Not on the issuer or bridged token list. That says nothing about risk either way.");
  return out;
}

const args = process.argv.slice(2);
if (import.meta.main) {
  if (args.length === 0) {
    console.log("Usage: node bin/check.ts <address or link> [more...]");
    process.exitCode = 1;
  }
  for (const a of args) console.log(`${describe(a).join("\n")}\n`);
}
