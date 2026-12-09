/** The wallets SKEPTIC supports for sign-in (DESIGN-BRIEF §2). Names match the Wallet Standard names. */
export const SUPPORTED_WALLETS = [
  { name: "Phantom", url: "https://phantom.com/download" },
  { name: "Solflare", url: "https://solflare.com/download" },
  { name: "Backpack", url: "https://backpack.app/downloads" },
] as const;

export function shortAddress(address: string): string {
  return address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}
