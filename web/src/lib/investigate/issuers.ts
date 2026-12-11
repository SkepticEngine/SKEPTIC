/**
 * Regulated stablecoins whose issuer keeps mint, freeze (and sometimes seize) powers on
 * purpose: to issue and redeem against deposits and to follow legal orders. Those powers
 * set HIGH DETECTED RISK like on any token, and the report says what HIGH means here.
 *
 * Matched by contract address only, never by name or symbol: a copycat called "USDC"
 * gets no note. Each entry was checked on-chain (name, issuer authorities) on 2026-12-06.
 * Safe to import on the client.
 */
export const ISSUER_STABLECOINS: Record<string, { name: string; issuer: string }> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { name: "USDC", issuer: "Circle" },
  HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr: { name: "EURC", issuer: "Circle" },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { name: "USDT", issuer: "Tether" },
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": { name: "PYUSD", issuer: "Paxos for PayPal" },
  "2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH": { name: "USDG", issuer: "Paxos" },
  USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB: { name: "USD1", issuer: "World Liberty Financial" },
};

export const ISSUER_FINDING = "issuer-stablecoin";
/** A bridged copy of a token from another chain (EVM): the bridge mints and burns it on purpose. */
export const BRIDGED_FINDING = "bridged-token";
