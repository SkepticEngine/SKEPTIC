/** Evidence links. Solscan for on-chain objects, DexScreener for pairs. */
import type { Evidence } from "./types";

export const link = {
  token: (mint: string): Evidence => ({ label: "Token on Solscan", url: `https://solscan.io/token/${mint}` }),
  holders: (mint: string): Evidence => ({ label: "Holder list", url: `https://solscan.io/token/${mint}#holders` }),
  account: (address: string, label = "Account"): Evidence => ({
    label,
    url: `https://solscan.io/account/${address}`,
  }),
  tx: (signature: string, label = "Transaction"): Evidence => ({
    label,
    url: `https://solscan.io/tx/${signature}`,
  }),
  pair: (url: string, label = "Pair on DexScreener"): Evidence => ({ label, url }),
};

export function short(address: string): string {
  return address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}
