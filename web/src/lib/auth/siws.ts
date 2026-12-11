import { createPublicKey, randomBytes, verify } from "node:crypto";
import { PublicKey } from "@solana/web3.js";

/**
 * Sign-In With Solana (message signing only).
 * The wallet signs a plain-text message. No transaction is built or sent,
 * and the server never sees or asks for a private key.
 */

export const NONCE_TTL_SECONDS = 5 * 60;

export type SiwsFields = {
  domain: string;
  uri: string;
  address: string;
  nonce: string;
  issuedAt: string;
  expirationTime: string;
};

/** Returns the canonical base58 address, or null if it is not a valid Solana public key. */
export function normalizeAddress(input: unknown): string | null {
  if (typeof input !== "string" || input.length < 32 || input.length > 44) return null;
  try {
    return new PublicKey(input).toBase58();
  } catch {
    return null;
  }
}

export function newNonce(): string {
  return randomBytes(16).toString("hex");
}

/**
 * The exact text the wallet signs. Keep it human-readable: users see it in the wallet popup.
 * No "Chain ID" line: Phantom refuses to show the request when it differs from the network
 * the wallet is on (e.g. testnet mode), and signing in does not depend on the network.
 */
export function buildMessage(f: SiwsFields): string {
  return [
    `${f.domain} wants you to sign in with your Solana account:`,
    f.address,
    "",
    "Sign in to SKEPTIC. This only signs a message. It does not send a transaction, move funds or cost a fee. SKEPTIC never asks for your private key or seed phrase.",
    "",
    `URI: ${f.uri}`,
    "Version: 1",
    `Nonce: ${f.nonce}`,
    `Issued At: ${f.issuedAt}`,
    `Expiration Time: ${f.expirationTime}`,
  ].join("\n");
}

/** Ed25519 check of `signature` over `message` by the wallet `address`. */
export function verifySignature(address: string, message: string, signature: Uint8Array): boolean {
  if (signature.length !== 64) return false;
  try {
    const raw = new PublicKey(address).toBytes();
    const key = createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(raw).toString("base64url") },
      format: "jwk",
    });
    return verify(null, Buffer.from(message, "utf8"), key, signature);
  } catch {
    return false;
  }
}
