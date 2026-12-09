/**
 * Recognise a token address and catch typos before a lookup.
 *
 * - Solana: base58 that decodes to exactly 32 bytes. Base58 carries no checksum, so a
 *   mistyped character can still give a valid-looking address: compare it with the source.
 * - EVM: 0x and 40 hex characters. A mixed-case address carries an EIP-55 checksum; a wrong
 *   one usually means a mistyped or tampered address, so it is reported, not silently fixed.
 */
import { keccak256, toHex } from "./keccak.ts";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Decode base58 (Bitcoin alphabet, as Solana uses it). Null when a character is not in it. */
export function base58Decode(s: string): Uint8Array | null {
  let n = 0n;
  for (const ch of s) {
    const v = BASE58.indexOf(ch);
    if (v < 0) return null;
    n = n * 58n + BigInt(v);
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  // each leading "1" stands for a leading zero byte
  for (const ch of s) {
    if (ch !== "1") break;
    bytes.unshift(0);
  }
  return new Uint8Array(bytes);
}

/** The EIP-55 mixed-case form of a 0x address. Throws on anything that is not 0x + 40 hex. */
export function toChecksumAddress(address: string): string {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error(`not an EVM address: ${address}`);
  const lower = address.slice(2).toLowerCase();
  const hash = toHex(keccak256(lower));
  let out = "0x";
  for (let i = 0; i < 40; i++) out += parseInt(hash[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
  return out;
}

export type ParsedAddress =
  | { kind: "solana"; address: string }
  | {
      kind: "evm";
      /** Lowercase: the form to compare and look up. */
      address: string;
      /** "valid": mixed case and correct. "invalid": mixed case and wrong. "none": all one case. */
      checksum: "valid" | "invalid" | "none";
    };

/** What kind of address this is, or null when it is neither. Surrounding spaces are ignored. */
export function parseAddress(input: string): ParsedAddress | null {
  const s = input.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) {
    const body = s.slice(2);
    const oneCase = body === body.toLowerCase() || body === body.toUpperCase();
    return {
      kind: "evm",
      address: s.toLowerCase(),
      checksum: oneCase ? "none" : toChecksumAddress(s) === s ? "valid" : "invalid",
    };
  }
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) && base58Decode(s)?.length === 32) return { kind: "solana", address: s };
  return null;
}
