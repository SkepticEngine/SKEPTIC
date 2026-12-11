/**
 * What a bot says. Pure text in, text out: shared by the X bot and, later, Telegram.
 *
 * Wording rules: observable facts and "Detected Risk", never a verdict such as "scam"
 * or "safe". No links: X charges far more for a post that contains one, and it turns
 * "pump.fun" or a token symbol like "free.com" into a link by itself.
 */
import { EVM_CHAINS, evmChainNames } from "../chains";
import { BRIDGED_FINDING, ISSUER_FINDING } from "../investigate/issuers";
import { riskDrivers, riskScore } from "../investigate/score";
import { isEvmReport, type AnyReport } from "../investigate/any";
import type { Finding, InvestigationReport } from "../investigate/types";

/** The colour dots and score bar of the bots' cards (Telegram and X). */
export const LEVEL_DOT: Record<InvestigationReport["classification"]["level"], string> = { LOW: "🟢", MODERATE: "🟡", ELEVATED: "🟠", HIGH: "🔴" };
export const SEVERITY_DOT: Record<string, string> = { high: "🔴", elevated: "🟠", moderate: "🟡", info: "⚪", ok: "🟢" };

/** ▰▰▱▱▱▱▱▱▱▱ for a 0–100 score: one block per started 10 points. */
export const scoreBar = (score: number) => {
  const full = Math.min(10, Math.ceil(Math.max(0, score) / 10));
  return "▰".repeat(full) + "▱".repeat(10 - full);
};

/** A short address: "JUPy…DvCN" on Solana, "0x4ed4…efed" on EVM chains. */
export const shortAddress = (a: string) => (a.startsWith("0x") ? `${a.slice(0, 6)}…${a.slice(-4)}` : `${a.slice(0, 4)}…${a.slice(-4)}`);

export const MAX_LENGTH = 280;
const X_LINK_LENGTH = 23;
const MAX_FACTS = 3;
export const DISCLAIMER = "Not financial advice";

/** Length the way X counts it: most non-Latin characters and emoji count as two. */
export function xLength(text: string): number {
  let n = 0;
  for (const ch of text.normalize("NFC")) {
    const c = ch.codePointAt(0)!;
    n += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
  }
  return n;
}

/**
 * A token's symbol is free text chosen by its creator. Only letters, digits, "_" and "-"
 * stay, so it cannot tag an account, add a link or break the layout of the reply.
 */
export function cleanSymbol(symbol: string | null): string {
  return [...(symbol ?? "").normalize("NFKC").replace(/[^\p{L}\p{N}_-]/gu, "")].slice(0, 12).join("");
}

export function factLine(f: Finding, r: Pick<AnyReport, "token">): string {
  const raw = r.token.symbol;
  const title = raw && f.id.startsWith("deployer") ? f.title.replace(raw, () => cleanSymbol(raw) || "the same") : f.title;
  return `${title.replace(/pump\.fun/gi, "Pump")}`;
}

/** A scan result in parts, for each bot to lay out its own way. */
export type ScanParts = {
  /** Cleaned symbol, "" when there is none worth showing. */
  symbol: string;
  mint: string;
  level: InvestigationReport["classification"]["level"];
  score: number;
  /** Why a regulated stablecoin is HIGH (its issuer's powers), or null. */
  note: string | null;
  /** Up to three facts: what raises the risk first, then what was checked and is fine. */
  facts: string[];
  /** The same facts with their severity, for the colour dot in front. */
  items: { text: string; severity: Finding["severity"] }[];
  /** All risk findings, including those not in `facts`. */
  drivers: number;
  /** Sections that could not be read. */
  unread: string[];
};

export function scanParts(r: AnyReport): ScanParts {
  const { score, sections } = riskScore(r);
  const drivers = riskDrivers(r);
  const fine = (["contract", "holders", "liquidity"] as const).flatMap((s) => r.findings.filter((f) => f.section === s && f.severity === "ok"));
  const issuer = r.findings.find((f) => f.id === ISSUER_FINDING);
  const bridged = r.findings.find((f) => f.id === BRIDGED_FINDING);
  return {
    symbol: cleanSymbol(r.token.symbol),
    mint: r.mint,
    level: r.classification.level,
    score,
    note:
      r.classification.level === "LOW"
        ? null
        : issuer
          ? `${issuer.title.replace(/^Issuer-controlled stablecoin: /, "Issuer-controlled stablecoin (")}): minting and freezing are by design, not fraud`
          : bridged
            ? `${bridged.title.replace(/^Bridged token: /, "Bridged token (")}): minting by its bridge is by design, not fraud`
            : null,
    facts: [...drivers, ...fine].slice(0, MAX_FACTS).map((f) => factLine(f, r)),
    items: [...drivers, ...fine].slice(0, MAX_FACTS).map((f) => ({ text: factLine(f, r), severity: f.severity })),
    drivers: drivers.length,
    unread: sections.filter((s) => s.score === null).map((s) => s.label),
  };
}

export const moreLine = (n: number) => `+${n} more risk finding${n === 1 ? "" : "s"}`;
export const unreadLine = (unread: string[]) => `Partial check, not read: ${unread.join(", ")}`;

/**
 * The scan result for X: the Telegram card in short (chain, level dot, score bar, the top
 * facts with their dots). `link` (a link to the full report) is off today; when given it
 * goes on the last line and is counted the way X counts it. `extra` lines (where the CA
 * came from) go above the disclaimer; facts are dropped first to make room.
 */
export function formatScan(r: AnyReport, opts: { link?: string; extra?: string[] } = {}): string {
  const p = scanParts(r);
  const lines = p.items.map((f) => `${SEVERITY_DOT[f.severity] ?? "⚪"} ${f.text}`);
  const drivers = p.drivers;

  const head = [
    // an EVM token names its chain: the same address can be another contract on another chain
    `🔍 SKEPTIC · ${isEvmReport(r) ? EVM_CHAINS[r.chain].name : "Solana"}`,
    // the address tells a token apart from others using the same symbol
    `${p.symbol ? `$${p.symbol}` : "Token"} · ${shortAddress(p.mint)}`,
    `${LEVEL_DOT[p.level]} ${p.level} DETECTED RISK`,
  ];
  const room = MAX_LENGTH - (opts.link ? X_LINK_LENGTH + 1 : 0);
  const build = (hint: boolean, extra: string[], shown: number) => {
    const more = drivers > shown ? [moreLine(drivers - shown)] : [];
    return [
      ...head,
      `${scoreBar(p.score)} ${p.score}/100${hint ? " · higher = more risk" : ""}`,
      ...(p.note ? [p.note] : []),
      ...lines.slice(0, shown),
      ...more,
      ...extra,
      ...(p.unread.length ? [unreadLine(p.unread)] : []),
      DISCLAIMER,
    ].join("\n");
  };
  const done = (text: string) => (opts.link ? `${text}\n${opts.link}` : text);

  // to make room, drop facts first, then the "higher = more risk" hint, then the extra lines
  for (const hint of [true, false]) {
    for (let shown = lines.length; shown >= 0; shown--) {
      const text = build(hint, opts.extra ?? [], shown);
      if (xLength(text) <= room) return done(text);
    }
  }
  return done(build(false, [], 0));
}

export const NO_CA = "No Solana contract address (CA) found in this post. Tag me again with the CA itself: links are not read for a token check.";

export const NOT_A_TOKEN = "That address is not a Solana token. Tag me again with the token's contract address (CA).";

/** NO_CA while EVM chains are on. */
export const NO_CA_EVM = "No token contract address (CA) found in this post. Tag me again with a Solana or 0x CA itself: links are not read for a token check.";

/** A 0x address DexScreener lists on no supported chain: X has no buttons to ask which one. */
export const notListedEvm = () =>
  `No pool found for that 0x address on ${evmChainNames()}, so its chain is not known. Check it on the SKEPTIC website, where you can pick the chain.`;

/** The address is also a token on other chains: the one with the most liquidity was checked. */
export const alsoListedLine = (chains: string[]) => `Same address also listed on ${chains.join(", ")}`;

/** UNAVAILABLE while EVM chains are on. */
export const UNAVAILABLE_ANY = "Chain data could not be read right now, so there is no result for this token. Please tag me again later.";

export const UNAVAILABLE = "Solana data could not be read right now, so there is no result for this token. Please tag me again later.";

export const limitReached = (perDay: number) =>
  `Daily limit reached: ${perDay} free token checks per account. Checking a token you already checked today is still free. Resets at 00:00 UTC.`;
