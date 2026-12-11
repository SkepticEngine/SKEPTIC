/**
 * The Telegram bot's decisions (@AskSkepticBot): which messages to answer, and with what.
 *
 * In a private chat a bare CA or a pump.fun / DexScreener link is enough. In groups only
 * /scan and /verify are answered, so normal chat is never interrupted. /verify runs a
 * Proof of Utility check (./verify) in the background and answers twice: "Checking…",
 * then the result. Replies use HTML with every
 * value escaped, and link previews are turned off when sending.
 */
import type { Consumed } from "../usage";
import { InvestigateError } from "../investigate";
import { dexscreenerToken, EVM_CHAIN_IDS, EVM_CHAINS, evmChainNames, evmRef, explorer, parseRef, reportPath, type EvmChainId } from "../chains";
import { isEvmReport, refOf, type AnyReport } from "../investigate/any";
import type { Resolved } from "../investigate/evm/resolve";
import type { LiquidityData } from "../investigate/types";
import { evmCandidates, hasEvmInput } from "./find-evm";
import { findMints, type Post, type ResolvePair } from "./find-mint";
import { DISCLAIMER, factLine, LEVEL_DOT, scanParts, scoreBar, SEVERITY_DOT, unreadLine } from "./reply";
import { riskScore } from "../investigate/score";
import type { SiteToken } from "../investigate/from-website";
import type { UtilityInput } from "../utility/types";
import { type FindSite, isStrong, NAME_ONLY, otherChainSentence, sourceLine, tokenButton } from "./site";
import { CHECKING, findVerifyTarget, linkKinds, offerHtml, QUEUED, VERIFY_FAILED, VERIFY_OFF, verifyHtml, verifyText, type AddressKind, type Verifier } from "./verify";

export const SITE = "https://www.useskeptic.com";
const MAX_TRIES = 3;
/** Messages answered per chat per minute; above it the chat is told once, then ignored. */
export const PER_CHAT_PER_MINUTE = 6;
/** Messages older than this (the bot was down) are not answered. */
const MAX_AGE_S = 15 * 60;
/** A "Run Verify" button works this long. */
export const OFFER_MS = 15 * 60_000;

/* ---------------- Telegram's update format (only what is used) ---------------- */

type Entity = { type: string; offset: number; length: number; url?: string };
export type TgMessage = {
  message_id: number;
  date: number;
  chat: { id: number; type: "private" | "group" | "supergroup" | "channel" };
  from?: { id: number; is_bot: boolean; username?: string };
  message_thread_id?: number;
  is_topic_message?: boolean;
  text?: string;
  caption?: string;
  entities?: Entity[];
  caption_entities?: Entity[];
  reply_to_message?: TgMessage;
};
/** A press on an inline button. */
export type TgCallback = { id: string; from: { id: number; username?: string }; message?: TgMessage; data?: string };
export type TgUpdate = { update_id: number; message?: TgMessage; callback_query?: TgCallback };
/** A button under a reply: one the bot answers (callback_data) or a link it opens (url). */
export type Button = { text: string; callback_data: string } | { text: string; url: string };

/** Telegram counts in UTF-16 code units, like JavaScript strings. */
function toPost(m: TgMessage): Post {
  const text = m.text ?? m.caption ?? "";
  const entities = m.entities ?? m.caption_entities ?? [];
  const urls = entities.flatMap((e) =>
    e.type === "text_link" && e.url ? [e.url] : e.type === "url" ? [text.slice(e.offset, e.offset + e.length)] : [],
  );
  return { id: String(m.message_id), authorId: String(m.from?.id ?? ""), text, urls };
}

export type Request =
  | { kind: "help" }
  | { kind: "scan"; post: Post; parent: Post | null }
  /** /scan with nothing to scan */
  | { kind: "usage" }
  | { kind: "verify"; post: Post; parent: Post | null }
  /** /verify with nothing to verify */
  | { kind: "verify_usage" }
  /** a project website (no CA): look for its token first, Verify when there is none */
  | { kind: "site"; post: Post };

/** The post with a project website and no CA or token page, if there is one. */
function siteOnly(post: Post, parent: Post | null): Post | null {
  const own = linkKinds(post);
  if (own.token) return null;
  if (own.site) return post;
  if (post.text.trim() || !parent) return null;
  const k = linkKinds(parent);
  return !k.token && k.site ? parent : null;
}

/**
 * What a message asks for, or null when the bot should stay quiet. `evm`: EVM addresses and
 * links (Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain, Elysium) count as tokens; only while that feature is on.
 */
export function readRequest(m: TgMessage, botUsername: string, evm = false): Request | null {
  const evmIn = (p: Post | null) => evm && !!p && hasEvmInput(p);
  if (!m.from || m.from.is_bot || m.chat.type === "channel") return null;
  const text = m.text ?? m.caption ?? "";
  const command = /^\/([A-Za-z_]+)(?:@([A-Za-z0-9_]+))?(?:\s|$)/.exec(text);
  // a command for another bot in the same group
  if (command?.[2] && command[2].toLowerCase() !== botUsername.toLowerCase()) return null;
  const name = command?.[1].toLowerCase();
  const isPrivate = m.chat.type === "private";

  if (name === "start" || name === "help") return { kind: "help" };
  const post = toPost(m);
  const parent = m.reply_to_message ? toPost(m.reply_to_message) : null;
  if (name === "scan" || name === "verify") {
    const rest = { ...post, text: text.slice(command![0].length) };
    const has = rest.text.trim() || rest.urls.length || parent;
    if (name === "verify") return has ? { kind: "verify", post: rest, parent } : { kind: "verify_usage" };
    if (!has) return { kind: "usage" };
    const site = evmIn(rest) || evmIn(parent) ? null : siteOnly(rest, parent);
    return site ? { kind: "site", post: site } : { kind: "scan", post: rest, parent };
  }
  if (command) return isPrivate ? { kind: "help" } : null;

  if (!isPrivate) {
    // groups (privacy mode on): only a message that names the bot, never links in normal chat
    const named = new RegExp(`(?<![A-Za-z0-9_])@${botUsername}(?![A-Za-z0-9_])`, "i");
    if (!named.test(text)) return null;
    const rest = { ...post, text: text.replace(new RegExp(named.source, "gi"), " ") };
    const kinds = linkKinds(rest);
    if (kinds.token || evmIn(rest)) return { kind: "scan", post: rest, parent };
    if (kinds.site) return { kind: "site", post: rest };
    return parent ? { kind: "scan", post: rest, parent } : { kind: "help" };
  }
  // private chat: a CA or a token page is Investigate; a project website is looked up first
  const kinds = linkKinds(post);
  if (!kinds.token && kinds.site && !evmIn(post)) return { kind: "site", post };
  return { kind: "scan", post, parent };
}

/* ---------------- texts ---------------- */

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The full report of a token ref (a Solana mint, or "<chain>:<address>"). */
export const reportUrl = (ref: string) => `${SITE}${reportPath(ref)}`;

const RULE = "━━━━━━━━━━━━━━━━━━";

/** "$12.4M", "$850K", "$912" */
export function money(n: number): string {
  const f = (v: number, s: string) => `$${v >= 100 ? Math.round(v) : Number(v.toFixed(1))}${s}`;
  if (n >= 1e9) return f(n / 1e9, "B");
  if (n >= 1e6) return f(n / 1e6, "M");
  if (n >= 1e3) return f(n / 1e3, "K");
  return `$${Math.round(n)}`;
}

/** "45m", "6h", "3d", "2y 10m" */
export function ageText(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${Math.round(hours)}h`;
  const days = hours / 24;
  if (days < 60) return `${Math.round(days)}d`;
  const months = Math.floor(days / 30.44);
  return months < 12 ? `${months}mo` : `${Math.floor(months / 12)}y${months % 12 ? ` ${months % 12}m` : ""}`;
}

export { scoreBar };

/** A section's data when it was read; null otherwise (or when a saved report lacks it). */
const dataOf = <T,>(s: { status: string; data?: T } | undefined): T | null => (s?.status === "ok" ? (s.data ?? null) : null);

export const dexUrl = (r: AnyReport) =>
  dataOf<{ pairs?: { url: string }[] }>(r.sections.liquidity)?.pairs?.[0]?.url || (isEvmReport(r) ? dexscreenerToken(r.chain, r.mint) : `https://dexscreener.com/solana/${r.mint}`);

const KEY_FINDINGS = 6;

/** "$0.4213", "$0.00001234", "$1,234" */
export function price(n: number): string {
  if (n >= 1000) return `$${Math.round(n).toLocaleString("en-US")}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n <= 0) return "$0";
  // four significant digits, always as plain decimals (never 1.2e-7)
  const decimals = Math.min(18, Math.max(2, Math.ceil(-Math.log10(n)) + 3));
  return `$${n.toFixed(decimals).replace(/0+$/, "").replace(/\.$/, "")}`;
}

const pctText = (n: number) => `${n >= 10 ? n.toFixed(1) : n.toFixed(2)}%`;
/** ▰▰▱▱▱ for one section's 0–100 score. */
const miniBar = (score: number) => {
  const full = Math.min(5, Math.ceil(Math.max(0, score) / 20));
  return "▰".repeat(full) + "▱".repeat(5 - full);
};

/**
 * DexScreener serves logos at a few fixed sizes; 128×128 is the smallest it accepts (96 or
 * 100 are refused). A small image makes Telegram show the logo small. Other hosts: as is.
 */
export function smallLogo(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname !== "cdn.dexscreener.com") return url;
    u.searchParams.set("width", "128");
    u.searchParams.set("height", "128");
    return u.toString();
  } catch {
    return url;
  }
}

const linkTag = (url: string, label: string) => `<a href="${escapeHtml(url).replace(/"/g, "&quot;")}">${escapeHtml(label)}</a>`;

/**
 * "DexScreener · Solscan · Website · Docs · X · Telegram": the chart and the explorer always,
 * then the links the token's team registered on DexScreener (one per kind).
 */
export function linksRow(r: AnyReport): string {
  const scan = isEvmReport(r)
    ? linkTag(explorer.token(r.chain, r.mint), EVM_CHAINS[r.chain].explorer.name)
    : linkTag(`https://solscan.io/token/${r.mint}`, "Solscan");
  const out = [linkTag(dexUrl(r), "DexScreener"), scan];
  const seen = new Set<string>();
  for (const l of r.token.links ?? []) {
    if (seen.has(l.kind) || !/^https:\/\//i.test(l.url)) continue;
    seen.add(l.kind);
    out.push(linkTag(l.url, l.label));
  }
  return `🔗 ${out.join(" · ")}`;
}

/** "Price & activity" lines; a value that could not be read, or that a shown key finding already says, is left out. */
function marketLines(r: AnyReport, shownIds: Set<string>): string[] {
  const out: string[] = [];
  const liq = dataOf<LiquidityData>(r.sections.liquidity);
  if (liq?.priceUsd != null && liq.priceUsd > 0) out.push(`Price  ${price(liq.priceUsd)}`);
  const cap = liq?.marketCapUsd ?? liq?.fdvUsd ?? null;
  if (cap) out.push(`Market cap  ${money(cap)}`);
  const curve = liq?.bondingCurve;
  const onCurve = curve && !curve.complete ? (curve.quoteAmount ?? curve.realSol) : null;
  if (onCurve !== null && curve) out.push(`On pump.fun curve  ${Number(onCurve.toPrecision(4)).toLocaleString("en-US")} ${escapeHtml(curve.quoteSymbol || "SOL")}`);
  else if (liq && Number.isFinite(liq.totalLiquidityUsd)) out.push(`Liquidity  ${money(liq.totalLiquidityUsd)}`);
  const trades = dataOf(r.sections.activity)?.trades;
  if (trades) {
    const w = trades.windows.h24;
    const min = trades.poolsListFull ? "≥ " : "";
    out.push(`Vol 24h  ${min}${money(w.volumeUsd)}`);
    if (!shownIds.has("trades-24h")) out.push(`Trades 24h  ${min}${w.buys.toLocaleString("en-US")} buys · ${w.sells.toLocaleString("en-US")} sells`);
  }
  const dep = dataOf<{ ageHours: number | null }>(r.sections.deployer)?.ageHours ?? null;
  const first = liq?.earliestPairAt ? (Date.now() - Date.parse(liq.earliestPairAt)) / 3_600_000 : null;
  const hours = dep ?? first;
  if (hours !== null && Number.isFinite(hours) && !shownIds.has("token-age") && !shownIds.has("pair-age")) out.push(`Age  ${ageText(hours)}`);
  return out;
}

/** "Holder distribution" lines, as on the report's Overview. */
function holderLines(r: AnyReport): string[] {
  const out: string[] = [];
  const count = dataOf(r.holderCount);
  if (count) out.push(`Holders  ${count.count.toLocaleString("en-US")}${count.lowerBound ? "+" : ""}`);
  const h = dataOf(r.sections.holders);
  if (h) {
    const wallets = (h.holders ?? []).filter((x) => !x.programControlled);
    out.push(`Top 10 wallets  ${pctText(h.top10WalletsPct)}`);
    if (wallets.length > 10) out.push(`Top ${Math.min(20, wallets.length)} wallets  ${pctText(wallets.slice(0, 20).reduce((t, x) => t + x.pctOfSupply, 0))}`);
    if (h.largestWallet) out.push(`Largest wallet  ${pctText(h.largestWallet.pctOfSupply)}`);
  }
  return out;
}

/**
 * The Investigate Overview as one Telegram message: score and level, the risk breakdown per
 * section, key findings, holder distribution and price & activity, with the token's logo
 * shown above it and link buttons below. The AI summary is left out: it repeats the key
 * findings (it is still on the full report). Nothing but the CA is in a code block, so a
 * tap copies only the CA.
 */
export function scanCard(r: AnyReport): { html: string; photo: string | null; buttons: Button[][] } {
  const p = scanParts(r);
  const score = riskScore(r);
  const name = r.token.name ? ` · ${escapeHtml([...r.token.name.normalize("NFKC")].slice(0, 32).join(""))}` : "";
  // Only sections that add risk points, or could not be read; a 0 says nothing in a chat.
  // Bar first: the bar characters have one width, so the rows line up without a code block.
  const breakdown = score.sections
    .filter((x) => x.score === null || x.score > 0)
    .map((x) => (x.score === null ? `─────  <i>not read</i> · ${escapeHtml(x.label)}` : `${miniBar(x.score)}  <b>${x.score}</b> · ${escapeHtml(x.label)}`));
  const shown = r.findings.slice(0, KEY_FINDINGS);
  const findings = shown.map(
    (f) => `${SEVERITY_DOT[f.severity] ?? "⚪"} ${escapeHtml(factLine(f, r))}${(r.classification.drivers ?? []).includes(f.id) ? " · <b>sets level</b>" : ""}`,
  );
  const holders = holderLines(r);
  const market = marketLines(r, new Set(shown.map((f) => f.id)));
  const html = [
    `🔍 <b>SKEPTIC</b> · Investigate${isEvmReport(r) ? ` · ${EVM_CHAINS[r.chain].name}` : ""}`,
    RULE,
    p.symbol ? `<b>$${escapeHtml(p.symbol)}</b>${name}` : `<b>Token</b>${name}`,
    `<code>${escapeHtml(p.mint)}</code>`,
    "",
    `${LEVEL_DOT[p.level]} <b>${p.level} DETECTED RISK</b>`,
    `${scoreBar(p.score)}  <b>${p.score}</b>/100 · <i>higher = more risk</i>`,
    `Coverage ${score.coverage.read}/${score.coverage.total} sections${r.classification.complete ? "" : " · <b>incomplete</b>"}`,
    ...(p.note ? [`<i>${escapeHtml(p.note)}</i>`] : []),
    ...(breakdown.length ? ["", "📊 <b>Risk breakdown</b>", ...breakdown] : []),
    "",
    `🔎 <b>Key findings</b>${r.findings.length > shown.length ? ` (${shown.length} of ${r.findings.length})` : ""}`,
    ...(findings.length ? findings : ["<i>None in the checks performed</i>"]),
    ...(holders.length ? ["", "👥 <b>Holder distribution</b>", ...holders] : []),
    ...(market.length ? ["", "📈 <b>Price & activity</b>", ...market] : []),
    ...(p.unread.length ? ["", `<i>${escapeHtml(unreadLine(p.unread))}</i>`] : []),
    "",
    linksRow(r),
    RULE,
    `<i>${DISCLAIMER}</i>`,
  ].join("\n");
  const image = r.token.image && /^https:\/\//.test(r.token.image) ? smallLogo(r.token.image) : null;
  return {
    html,
    photo: image,
    // DexScreener is in the links row, so the only button is the full report
    buttons: [[{ text: "📄 Full report on SKEPTIC", url: reportUrl(refOf(r)) }]],
  };
}

/** The line under a token result that explains its Run Verify button. */
export const verifyNote = (free: boolean) =>
  `<i>Run Verify checks the product behind this token (1–3 min). ${free ? "Verified in the last 24 hours: free." : "Uses your monthly free Verify."}</i>`;

/** The card's text alone (tests, and places that add their own lines). */
export const scanHtml = (r: AnyReport): string => scanCard(r).html;

export const HELP = [
  "<b>SKEPTIC</b> checks a Solana token on-chain: who controls it, who holds it, its liquidity and its developer.",
  "",
  "<b>In this chat:</b> send a token's contract address (CA), or a pump.fun or DexScreener link. Send a project website or GitHub link to get a <b>Run Verify</b> button.",
  "<b>In groups:</b> <code>/scan &lt;CA&gt;</code>, <code>/verify &lt;link&gt;</code>, or <code>@AskSkepticBot</code> with a CA or a link. Replying <code>/scan</code> or <code>/verify</code> to a message works too.",
  "",
  "<b>Verify</b> (Proof of Utility): <code>/verify &lt;website, GitHub repo, CA or program id&gt;</code> looks for public evidence that a product exists and is used. It takes 1–3 minutes.",
  "",
  "Free: 3 new tokens a day, and 1 Verify a month. Checking the same token or target again is free.",
  `<i>${DISCLAIMER}</i>`,
].join("\n");

/** HELP while EVM chains are on. */
export const HELP_EVM = HELP.replace("checks a Solana token on-chain", `checks a token on Solana, ${evmChainNames()} on-chain`).replace(
  "or a pump.fun or DexScreener link.",
  `or a pump.fun or DexScreener link, or a token page on ${EVM_CHAIN_IDS.map((c) => EVM_CHAINS[c].explorer.name).join(", ")}.`,
);
export const PICK_CHAIN = (n: number) => `This address is a token on ${n} chains. Pick one:`;
export const NOT_LISTED = `DexScreener lists no pool for this address on ${evmChainNames()}. Pick the chain to check it anyway:`;
export const notEvmToken = (chain: EvmChainId) => `No token contract at that address on ${EVM_CHAINS[chain].name}. Send the token's contract address (CA).`;

export const pickToken = (host: string, n: number) =>
  `${n} tokens found on <b>${escapeHtml(host)}</b>. Pick the one to check:`;
/** Only tokens sharing the site's name were found (no CA on the page, no profile listing it). */
export const nameOnly = (host: string, tokens: SiteToken[]) =>
  [
    `No CA found on <b>${escapeHtml(host)}</b>. Solana token${tokens.length === 1 ? "" : "s"} with the same name: ${tokens.map((t) => escapeHtml(tokenButton(t))).join(", ")}.`,
    escapeHtml(NAME_ONLY),
  ].join("\n");
const targetLabel = (i: UtilityInput) => i.url ?? i.github ?? i.mint ?? i.programId ?? "";
export const EXPIRED = "This button expired. Send the link again.";
export const NOT_YOURS = "Only the person who sent the link can run this Verify.";
export const VERIFY_USAGE =
  "Send <code>/verify &lt;website, GitHub repo, CA or program id&gt;</code>, or reply <code>/verify</code> to a message that has one.";
export const NO_TARGET = "Nothing to verify found. Send a website, a GitHub repository, a token CA or a program id.";
export const USAGE = "Send <code>/scan &lt;CA&gt;</code>, or reply <code>/scan</code> to a message that has the token's contract address.";
export const NO_CA = "No Solana contract address (CA) found. Send the CA, or a pump.fun or DexScreener link.";
export const NOT_A_TOKEN = "That address is not a Solana token. Send the token's contract address (CA).";
export const UNAVAILABLE = "Solana data could not be read right now, so there is no result. Please try again in a few minutes.";
export const SLOW_DOWN = "Too many checks in this chat right now. Please wait a minute.";
export const limitReached = (perDay: number) =>
  `Daily limit reached: ${perDay} free token checks a day. Checking a token you already checked today is still free. Resets at 00:00 UTC.`;

/* ---------------- answering ---------------- */

export type TgDeps = {
  botUsername: string;
  /** A token ref: a Solana mint, or "<chain>:<address>" for an EVM token. */
  scan(ref: string): Promise<{ report: AnyReport; fresh: boolean }>;
  quota: {
    use(userId: string, mint: string): Promise<Consumed>;
    giveBack(userId: string, mint: string, period: string): Promise<void>;
  };
  record(report: AnyReport): Promise<void>;
  /** EVM chains (Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain, Elysium); answered only while on() says so. */
  evm?: { on(): Promise<boolean>; resolve(input: string): Promise<Resolved | null> };
  resolvePair: ResolvePair;
  /** Sends HTML as a reply to the message, with inline buttons when given; with `photo`, as the caption of that image. */
  send(m: TgMessage, html: string, buttons?: Button[][], photo?: string): Promise<void>;
  /** Answers a button press so the button stops spinning; `alert` shows it as a pop-up. */
  answerPress(callbackId: string, text?: string, alert?: boolean): Promise<void>;
  /** Removes the buttons under a message the bot sent. */
  clearButtons(m: TgMessage): Promise<void>;
  /** Looks for a project website's token (Investigate from a website). Without it a website goes to Verify. */
  findSite?: FindSite;
  verify?: {
    verifier: Verifier;
    addressKind: AddressKind;
    /** True while Verify is switched off. */
    off(): Promise<boolean>;
  };
  /** Errors of work that finishes after handle() returned (a Verify result). */
  onError?(e: unknown, m: TgMessage): void;
  now?(): number;
};

/** What the bot answers a scan with. */
type Reply = { html: string; fresh?: AnyReport; photo?: string | null; buttons?: Button[][]; mint?: string };

/** "Verify" checks Solana tokens only: an EVM result gets no Verify button. */
const verifiable = (r: AnyReport) => (isEvmReport(r) ? undefined : r.mint);

export function createTelegramBot(deps: TgDeps) {
  const now = () => deps.now?.() ?? Date.now();
  // chat id → times of answered messages in the last minute, and whether it was told to wait
  const recent = new Map<number, { at: number[]; told: boolean }>();

  function allowed(chatId: number): boolean | "tell" {
    const t = now();
    const entry = recent.get(chat(chatId))!;
    entry.at = entry.at.filter((x) => t - x < 60_000);
    if (entry.at.length >= PER_CHAT_PER_MINUTE) {
      if (entry.told) return false;
      entry.told = true;
      return "tell";
    }
    entry.at.push(t);
    entry.told = false;
    return true;
  }
  function chat(id: number) {
    if (!recent.has(id)) recent.set(id, { at: [], told: false });
    if (recent.size > 5_000) recent.delete(recent.keys().next().value!);
    return id;
  }

  /** One token checked with the person's daily allowance. Throws when Solana could not be read. */
  async function scanMint(mint: string, userId: string): Promise<Reply> {
    const use = await deps.quota.use(userId, mint);
    if (!use.allowed) return { html: limitReached(use.limit) };
    try {
      const { report, fresh } = await deps.scan(mint);
      return { ...scanCard(report), mint: verifiable(report), ...(fresh ? { fresh: report } : {}) };
    } catch (e) {
      if (!use.repeat) await deps.quota.giveBack(userId, mint, use.period);
      const ref = parseRef(mint);
      if (e instanceof InvestigateError && e.code !== "rpc_unavailable") return { html: ref && ref.chain !== "solana" ? notEvmToken(ref.chain) : NOT_A_TOKEN };
      throw e;
    }
  }

  /** EVM inputs in the message: one chain → its card; several (or none listed) → chain buttons. Null when there are none. */
  async function answerEvm(m: TgMessage, req: Extract<Request, { kind: "scan" }>, userId: string): Promise<Reply | null> {
    if (!deps.evm || !(await deps.evm.on())) return null;
    const inputs = [req.post, ...(req.parent ? [req.parent] : [])].flatMap(evmCandidates).slice(0, MAX_TRIES);
    for (const input of inputs) {
      const found = await deps.evm.resolve(input);
      if (!found) continue;
      if (found.tokens.length === 1) return scanMint(evmRef(found.tokens[0].chain, found.tokens[0].address), userId);
      const options = found.tokens.length
        ? found.tokens.map((t) => ({ chain: t.chain, address: t.address }))
        : found.address
          ? EVM_CHAIN_IDS.map((chain) => ({ chain, address: found.address! }))
          : [];
      if (!options.length) continue;
      const id = keep({ kind: "chains", userId: m.from!.id, m, at: now(), options });
      const buttons = options.map((o, i) => ({ text: EVM_CHAINS[o.chain].name, callback_data: `c:${id}:${i}` }));
      // three to a row: five chain names do not fit one row on a phone
      const rows = Array.from({ length: Math.ceil(buttons.length / 3) }, (_, r) => buttons.slice(r * 3, r * 3 + 3));
      return { html: found.tokens.length ? PICK_CHAIN(options.length) : NOT_LISTED, buttons: rows };
    }
    return inputs.length ? { html: NOT_A_TOKEN } : null;
  }

  /** The reply, and the report to record once the reply is out. Throws when Solana could not be read. */
  async function answer(m: TgMessage, req: Extract<Request, { kind: "scan" }>, userId: string): Promise<Reply> {
    const evm = await answerEvm(m, req, userId);
    if (evm) return evm;
    let tries = 0;
    for await (const mint of findMints(req, deps.resolvePair)) {
      if (++tries > MAX_TRIES) break;
      const use = await deps.quota.use(userId, mint);
      if (!use.allowed) return { html: limitReached(use.limit) };
      try {
        const { report, fresh } = await deps.scan(mint);
        return { ...scanCard(report), mint: verifiable(report), ...(fresh ? { fresh: report } : {}) };
      } catch (e) {
        if (!use.repeat) await deps.quota.giveBack(userId, mint, use.period);
        if (!(e instanceof InvestigateError) || e.code === "rpc_unavailable") throw e;
      }
    }
    return { html: tries ? NOT_A_TOKEN : NO_CA };
  }

  // Verify results still to be sent; handle() does not wait 1–3 minutes for them
  const pending = new Set<Promise<void>>();

  /** What a Verify request points at; null after a reply was already sent. */
  async function target(m: TgMessage, req: { post: Post; parent: Post | null }): Promise<UtilityInput | null> {
    const v = deps.verify;
    if (!v || (await v.off())) return deps.send(m, VERIFY_OFF).then(() => null);
    let input: UtilityInput | null;
    try {
      input = await findVerifyTarget(req, { resolvePair: deps.resolvePair, addressKind: v.addressKind });
    } catch {
      return deps.send(m, UNAVAILABLE).then(() => null);
    }
    if (!input) await deps.send(m, NO_TARGET);
    return input;
  }

  async function verify(m: TgMessage, req: Extract<Request, { kind: "verify" }>): Promise<void> {
    const input = await target(m, req);
    if (input) await start(m, input);
  }

  async function start(m: TgMessage, input: UtilityInput): Promise<void> {
    const v = deps.verify!;
    const group = m.chat.type === "private" ? undefined : String(m.chat.id);
    const o = await v.verifier.request({ userKey: `tg:${m.from!.id}`, group, input });
    if (o.kind === "reused") return deps.send(m, verifyHtml(o.report));
    if (o.kind !== "started") return deps.send(m, verifyText(o, "useskeptic.com"));
    await deps.send(m, o.queued ? QUEUED : CHECKING);
    const done = o.result
      .then(
        (report) => deps.send(m, verifyHtml(report)),
        () => deps.send(m, VERIFY_FAILED),
      )
      .catch((e) => deps.onError?.(e, m))
      .finally(() => pending.delete(done));
    pending.add(done);
  }

  /* ---------- buttons: "Run Verify", or one per token found on a site ---------- */

  type Offer = { userId: number; m: TgMessage; at: number } & (
    | { kind: "verify"; input: UtilityInput }
    | { kind: "tokens"; host: string; input: UtilityInput; tokens: SiteToken[] }
    | { kind: "chains"; options: { chain: EvmChainId; address: string }[] }
  );
  const offers = new Map<string, Offer>();
  let offerCount = 0;

  function keep(o: Offer): string {
    for (const [id, x] of offers) if (now() - x.at > OFFER_MS) offers.delete(id);
    if (offers.size > 2_000) offers.delete(offers.keys().next().value!);
    const id = `${(++offerCount).toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    offers.set(id, o);
    return id;
  }

  /** The "Run Verify" line and button for a private chat, or null when Verify is off. */
  async function verifyButton(m: TgMessage, input: UtilityInput): Promise<{ html: string; button: Button; free: boolean } | null> {
    const v = deps.verify;
    if (!v || (await v.off())) return null;
    const id = keep({ kind: "verify", userId: m.from!.id, m, at: now(), input });
    const free = (await v.verifier.recent(input)) !== null;
    return { html: offerHtml(targetLabel(input), free), button: { text: "Run Verify", callback_data: `v:${id}` }, free };
  }

  async function offerVerify(m: TgMessage, input: UtilityInput): Promise<void> {
    const b = await verifyButton(m, input);
    if (!b) return deps.send(m, VERIFY_OFF);
    await deps.send(m, b.html, [[b.button]]);
  }

  /** Investigate a token found on a site, saying where its CA came from; in a private chat also offer Verify for the site. */
  async function investigateFound(m: TgMessage, userId: number, host: string, token: SiteToken, input: UtilityInput): Promise<void> {
    let reply: Reply;
    try {
      reply = await scanMint(token.mint, String(userId));
    } catch {
      reply = { html: UNAVAILABLE };
    }
    const html = `${escapeHtml(sourceLine(host, token))}\n\n${reply.html}`;
    const b = m.chat.type === "private" ? await verifyButton(m, input) : null;
    const rows = [...(reply.buttons ?? []), ...(b ? [[b.button]] : [])];
    await deps.send(m, b ? `${html}\n\n${b.html}` : html, rows.length ? rows : undefined, reply.photo ?? undefined);
    if (reply.fresh) await deps.record(reply.fresh);
  }

  /** A project website: its token if the site shows one (or a choice of them), else Verify. */
  async function site(m: TgMessage, req: Extract<Request, { kind: "site" }>): Promise<void> {
    const input = await findVerifyTarget({ post: req.post, parent: null }, { resolvePair: deps.resolvePair, addressKind: async () => "mint" });
    if (!input) return deps.send(m, NO_CA);
    const lookup = input.url && deps.findSite ? await deps.findSite(input.url).catch(() => null) : null;
    const strong = lookup?.ok ? lookup.tokens.filter(isStrong) : [];
    if (lookup?.ok && strong.length === 1) return investigateFound(m, m.from!.id, lookup.host, strong[0], input);
    if (lookup?.ok) {
      // only the name matches: never checked on its own, the sender picks (or runs Verify)
      const weak = !strong.length;
      const tokens = weak ? lookup.tokens : strong;
      const rows = tokenRows(keep({ kind: "tokens", userId: m.from!.id, m, at: now(), host: lookup.host, input, tokens }), tokens);
      let html = weak ? nameOnly(lookup.host, tokens) : pickToken(lookup.host, tokens.length);
      if (weak) {
        const b = await verifyButton(m, input);
        if (b) {
          html += `\n\n${b.html}`;
          rows.push([b.button]);
        }
      }
      return deps.send(m, html, rows);
    }
    // no Solana token for the site, or it could not be read: Verify the product instead
    const other = otherChainSentence(lookup);
    if (m.chat.type === "private") {
      if (!other) return offerVerify(m, input);
      const b = await verifyButton(m, input);
      return b ? deps.send(m, `${escapeHtml(other)}\n\n${b.html}`, [[b.button]]) : deps.send(m, `${escapeHtml(other)}\n\n${VERIFY_OFF}`);
    }
    if (other) await deps.send(m, escapeHtml(other));
    if (!deps.verify || (await deps.verify.off())) return deps.send(m, VERIFY_OFF);
    await start(m, input);
  }

  function tokenRows(id: string, tokens: SiteToken[]): Button[][] {
    const buttons = tokens.map((t, i) => ({ text: tokenButton(t), callback_data: `t:${id}:${i}` }));
    const rows: Button[][] = [];
    for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
    return rows;
  }

  async function press(cb: TgCallback): Promise<void> {
    const [kind, id, index] = (cb.data ?? "").split(":");
    const o = id ? offers.get(id) : undefined;
    if (
      !o ||
      now() - o.at > OFFER_MS ||
      (kind === "t" && o.kind !== "tokens") ||
      (kind === "v" && o.kind !== "verify") ||
      (kind === "c" && o.kind !== "chains") ||
      (o.kind === "chains" && kind !== "c")
    ) {
      if (id) offers.delete(id);
      await deps.answerPress(cb.id, EXPIRED, true);
      if (cb.message) await deps.clearButtons(cb.message).catch(() => {});
      return;
    }
    if (cb.from.id !== o.userId) return deps.answerPress(cb.id, NOT_YOURS, true);
    if (o.kind === "chains") {
      const opt = o.options[Number(index)];
      if (!opt) return deps.answerPress(cb.id, EXPIRED, true);
      offers.delete(id);
      await deps.answerPress(cb.id, `Checking on ${EVM_CHAINS[opt.chain].name}`);
      if (cb.message) await deps.clearButtons(cb.message).catch(() => {});
      let reply: Reply;
      try {
        reply = await scanMint(evmRef(opt.chain, opt.address), String(o.userId));
      } catch {
        reply = { html: UNAVAILABLE };
      }
      await deps.send(o.m, reply.html, reply.buttons, reply.photo ?? undefined);
      if (reply.fresh) await deps.record(reply.fresh);
      return;
    }
    if (o.kind === "tokens") {
      const token = o.tokens[Number(index)];
      if (!token) return deps.answerPress(cb.id, EXPIRED, true);
      offers.delete(id);
      await deps.answerPress(cb.id, `Checking ${tokenButton(token)}`);
      if (cb.message) await deps.clearButtons(cb.message).catch(() => {});
      return investigateFound(o.m, o.userId, o.host, token, o.input);
    }
    offers.delete(id);
    await deps.answerPress(cb.id, "Starting Verify");
    if (cb.message) await deps.clearButtons(cb.message).catch(() => {});
    await start(o.m, o.input);
  }

  async function handle(update: TgUpdate): Promise<void> {
    if (update.callback_query) return press(update.callback_query);
    const m = update.message;
    if (!m || now() / 1000 - m.date > MAX_AGE_S) return;
    const evmOn = deps.evm ? await deps.evm.on().catch(() => false) : false;
    const req = readRequest(m, deps.botUsername, evmOn);
    if (!req) return;
    const ok = allowed(m.chat.id);
    if (!ok) return;
    if (ok === "tell") return deps.send(m, SLOW_DOWN);
    if (req.kind === "help") return deps.send(m, evmOn ? HELP_EVM : HELP);
    if (req.kind === "usage") return deps.send(m, USAGE);
    if (req.kind === "verify_usage") return deps.send(m, VERIFY_USAGE);
    if (req.kind === "verify") return verify(m, req);
    if (req.kind === "site") return site(m, req);
    let reply: Reply;
    try {
      reply = await answer(m, req, String(m.from!.id));
    } catch {
      reply = { html: UNAVAILABLE };
    }
    // a token result also offers Verify for the product behind it (pressed by the sender only)
    const b = reply.mint ? await verifyButton(m, { mint: reply.mint }).catch(() => null) : null;
    if (b) {
      reply = { ...reply, html: `${reply.html}

${verifyNote(b.free)}`, buttons: [...(reply.buttons ?? []), [{ ...b.button, text: "🔍 Run Verify" }]] };
    }
    await deps.send(m, reply.html, reply.buttons, reply.photo ?? undefined);
    if (reply.fresh) await deps.record(reply.fresh);
  }

  /** Resolves when every Verify result was sent (for stopping, and tests). */
  async function idle(): Promise<void> {
    while (pending.size) await Promise.all(pending);
  }

  return { handle, idle };
}
