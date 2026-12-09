/** Display helpers for Investigate pages. Pure functions, safe on server and client. */

/** Same character set and length rule the engine uses (base58, 32–44 chars). The server does the full check. */
export const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function validateAddress(value: string): string | null {
  const v = value.trim();
  if (!v) return "Paste a token contract address.";
  if (/\s/.test(v)) return "The address contains spaces.";
  if (/[0OIl]/.test(v) && /^[0-9A-Za-z]+$/.test(v))
    return "Solana addresses never contain 0, O, I or l. Check for a typo.";
  if (!/^[0-9A-Za-z]+$/.test(v)) return "Solana addresses contain only letters and digits.";
  if (v.length < 32 || v.length > 44) return `A Solana address has 32–44 characters; this one has ${v.length}.`;
  if (!SOLANA_ADDRESS.test(v)) return "That is not a valid Solana address.";
  return null;
}

export function short(address: string, head = 4, tail = 4): string {
  return address.length > head + tail + 2 ? `${address.slice(0, head)}…${address.slice(-tail)}` : address;
}

const usdFmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usdSmall = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 4 });

export function usd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.abs(n) >= 1 ? usdFmt.format(n) : usdSmall.format(n);
}

export function num(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { maximumFractionDigits: digits });
}

/** "1 wallet", "2 wallets". */
export function plural(n: number, noun: string): string {
  return `${num(n)} ${noun}${n === 1 ? "" : "s"}`;
}

export function compact(n: number): string {
  return n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 });
}

export function pct(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return `${Number(n.toFixed(digits))}%`;
}

/** "3 h", "11 days", "2 y" from a number of hours. */
export function duration(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.round(hours)} h`;
  const days = hours / 24;
  if (days < 60) return `${Math.round(days)} days`;
  if (days < 730) return `${Math.round(days / 30.4)} months`;
  return `${(days / 365).toFixed(1)} years`;
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  const h = (now - t) / 3_600_000;
  return h < 0 ? "just now" : `${duration(h)} ago`;
}

/** "2026-11-22 09:41 UTC" */
export function utc(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export const solscan = {
  account: (a: string) => `https://solscan.io/account/${a}`,
  token: (m: string) => `https://solscan.io/token/${m}`,
  tx: (s: string) => `https://solscan.io/tx/${s}`,
};

/** An outside link is rendered only when it is http(s): never javascript:, data: or the like. */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url, "https://skeptic.invalid");
    if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
    return url;
  } catch {
    return undefined;
  }
}
