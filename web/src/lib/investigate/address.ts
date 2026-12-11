import { PublicKey } from "@solana/web3.js";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** A base58 string that decodes to a 32-byte Solana public key. */
export function isSolanaAddress(value: string): boolean {
  if (!BASE58.test(value)) return false;
  try {
    new PublicKey(value);
    return true;
  } catch {
    return false;
  }
}
