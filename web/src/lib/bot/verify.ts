/**
 * Verify (Proof of Utility) through the bots: what to check, who may start a run, and
 * the queue. Only checks A, C and D run (the free lightweight check), never a Live Test.
 *
 * Limits, in the order they apply:
 *   1. A report of the same target from the last `reuseHours` (anyone's) is sent again:
 *      no new run, no allowance used.
 *   2. The person's monthly FREE allowance (`utility_check`); the same target again in
 *      the same month is free, as on the website.
 *   3. Per bot: `perDay` new runs a UTC day and `perHour` in any hour; per Telegram
 *      group `perGroupPerDay`. At most `parallel` runs at once, the rest wait in a queue.
 * A run that fails gives its allowance and its place back.
 */
import type { Consumed } from "../usage";
import { isSolanaAddress } from "../investigate/address";
import { reportLabel, targetKey } from "../utility/storage";
import { InputError, parseInput } from "../utility/input";
import type { UtilityInput, UtilityReport } from "../utility/types";
import { utilityView, type Tile, type Tone } from "../utility/view";
import { evmLink } from "../chains";
import { isTokenLink, mintInLink, type Post, type ResolvePair } from "./find-mint";
import { cleanSymbol, DISCLAIMER, MAX_LENGTH, xLength } from "./reply";

/* ---------------- settings ---------------- */

export type VerifyLimits = {
  perDay: number;
  perHour: number;
  /** Telegram groups only; 0 for X. */
  perGroupPerDay: number;
  parallel: number;
  reuseHours: number;
};

/**
 * From the environment, with the approved defaults:
 *   BOT_VERIFY_TG_PER_DAY=20  BOT_VERIFY_TG_PER_HOUR=5  BOT_VERIFY_TG_GROUP_PER_DAY=3
 *   BOT_VERIFY_X_PER_DAY=10   BOT_VERIFY_X_PER_HOUR=10
 *   BOT_VERIFY_PARALLEL=1 (1 or 2)  BOT_VERIFY_REUSE_HOURS=24
 */
export function verifyLimits(bot: "tg" | "x", env: Record<string, string | undefined> = process.env): VerifyLimits {
  const num = (name: string, fallback: number, min = 0, max = 10_000) => {
    const v = Number(env[name]?.trim());
    return env[name]?.trim() && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : fallback;
  };
  const p = bot === "tg" ? "BOT_VERIFY_TG" : "BOT_VERIFY_X";
  const perDay = num(`${p}_PER_DAY`, bot === "tg" ? 20 : 10);
  return {
    perDay,
    perHour: num(`${p}_PER_HOUR`, bot === "tg" ? 5 : perDay),
    perGroupPerDay: bot === "tg" ? num("BOT_VERIFY_TG_GROUP_PER_DAY", 3) : 0,
    parallel: num("BOT_VERIFY_PARALLEL", 1, 1, 2),
    reuseHours: num("BOT_VERIFY_REUSE_HOURS", 24, 0, 24 * 30),
  };
}

/* ---------------- what to check ---------------- */

/** "program" when the address is an executable program, "mint" otherwise. Throws when Solana cannot be read. */
export type AddressKind = (address: string) => Promise<"mint" | "program">;

// Links to the conversation itself, never what someone wants checked.
const IGNORED_HOSTS = /^(?:www\.)?(?:x\.com|twitter\.com|t\.co|t\.me|telegram\.me|mobile\.twitter\.com)$/i;
const HTTP_URL = /https?:\/\/[^\s<>"']+/gi;
const BARE_DOMAIN = /(?<![\w@./-])(?:[a-z0-9-]+\.)+[a-z]{2,24}(?:\/[^\s<>"']*)?(?![\w-])/gi;
const ADDRESS = /(?<![A-Za-z0-9])[1-9A-HJ-NP-Za-km-z]{32,44}(?![A-Za-z0-9])/g;
// "node.js" or "main.rs" in a sentence is a file, not a website
const FILE_ENDING = /\.(?:js|ts|jsx|tsx|py|rs|sol|md|json|txt|png|jpe?g|gif|pdf|exe|zip|toml|ya?ml|sh)$/i;

const trimUrl = (u: string) => u.replace(/[)\].,!?'"]+$/, "");

function hostOf(u: string): string | null {
  try {
    return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname;
  } catch {
    return null;
  }
}

function urlsIn(post: Post): string[] {
  const fromText = post.text.match(HTTP_URL) ?? [];
  const bare = (post.text.replace(HTTP_URL, " ").match(BARE_DOMAIN) ?? []).filter((d) => !FILE_ENDING.test(hostOf(d) ?? ""));
  return [...new Set([...post.urls, ...fromText, ...bare].map(trimUrl))].filter((u) => {
    const h = hostOf(u);
    return h && !IGNORED_HOSTS.test(h);
  });
}

/** A token's page (pump.fun, DexScreener, Birdeye, a block explorer…), not a product website. */
const isTokenPage = (u: string) => isTokenLink(u) || evmLink(u) !== null;

/**
 * What a message points at, for routing: `token` (a CA, or a token page such as pump.fun,
 * DexScreener or a block explorer) goes to Investigate, which takes the CA only and asks
 * for it when there is just a link; `site` (a project website or GitHub repository) can go
 * to Verify.
 */
export function linkKinds(post: Post): { token: boolean; site: boolean } {
  const urls = urlsIn(post);
  const addresses = (post.text.replace(HTTP_URL, " ").replace(BARE_DOMAIN, " ").match(ADDRESS) ?? []).filter(isSolanaAddress);
  return { token: addresses.length > 0 || urls.some(isTokenPage), site: urls.some((u) => !isTokenPage(u)) };
}

/**
 * The first thing in the message (then in the message it replies to) that Verify can
 * check: a pump.fun / DexScreener link (its token), a website or GitHub repository, a
 * token CA or a program id. Null when there is nothing.
 */
export async function findVerifyTarget(
  { post, parent }: { post: Post; parent: Post | null },
  deps: { resolvePair: ResolvePair; addressKind: AddressKind },
): Promise<UtilityInput | null> {
  for (const p of parent ? [post, parent] : [post]) {
    for (const url of urlsIn(p)) {
      // a token page on pump.fun or DexScreener: verify the token
      const mint = await mintInLink(url, deps.resolvePair);
      if (mint) return { mint };
      try {
        return parseInput({ url });
      } catch (e) {
        if (!(e instanceof InputError)) throw e;
      }
    }
    for (const address of (p.text.replace(HTTP_URL, " ").match(ADDRESS) ?? []).filter(isSolanaAddress)) {
      return (await deps.addressKind(address)) === "program" ? { programId: address } : { mint: address };
    }
  }
  return null;
}

/* ---------------- who may start a run ---------------- */

export type VerifyDeps = {
  limits: VerifyLimits;
  /** The newest stored report of a target, or null. */
  latest(targetKey: string): Promise<UtilityReport | null>;
  /** Runs checks A, C and D and stores the report. */
  run(input: UtilityInput): Promise<UtilityReport>;
  quota: {
    use(userKey: string, target: string): Promise<Consumed>;
    giveBack(userKey: string, target: string, period: string): Promise<void>;
  };
  now?(): number;
  /** Test accounts (BOT_UNLIMITED_*): no monthly allowance and no bot caps. */
  unlimited?(userKey: string): boolean;
};

export type VerifyOutcome =
  | { kind: "reused"; report: UtilityReport }
  | { kind: "limit"; resetsAt: string }
  | { kind: "busy"; why: "day" | "hour" | "group" }
  /** `result` settles when the run is done; it rejects when the run failed. */
  | { kind: "started"; queued: boolean; result: Promise<UtilityReport> };

const HOUR = 3_600_000;
const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);

export function createVerifier(deps: VerifyDeps) {
  const { limits } = deps;
  const now = () => deps.now?.() ?? Date.now();
  /** Start times of new runs in the last day, per bot and per group. */
  let runs: number[] = [];
  const groups = new Map<string, number[]>();
  const inFlight = new Map<string, Promise<UtilityReport>>();
  let running = 0;
  const waiting: (() => void)[] = [];

  const today = (times: number[]) => times.filter((t) => dayOf(t) === dayOf(now()));

  /** Counts runs started before this process (from the allowance table), so a restart does not reset the caps. */
  function seed(times: number[]) {
    runs = [...runs, ...times].filter((t) => now() - t < 24 * HOUR);
  }

  async function slot(): Promise<void> {
    if (running < limits.parallel) {
      running++;
      return;
    }
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  function free() {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }

  function capHit(group: string | undefined): "day" | "hour" | "group" | null {
    runs = today(runs);
    if (runs.length >= limits.perDay) return "day";
    if (runs.filter((t) => now() - t < HOUR).length >= limits.perHour) return "hour";
    if (group !== undefined) {
      const g = today(groups.get(group) ?? []);
      groups.set(group, g);
      if (g.length >= limits.perGroupPerDay) return "group";
    }
    return null;
  }

  async function request({ userKey, group, input }: { userKey: string; group?: string; input: UtilityInput }): Promise<VerifyOutcome> {
    const target = targetKey({ input });
    const joined = inFlight.get(target);
    if (joined) return { kind: "started", queued: false, result: joined };

    const last = await recent(input);
    if (last) return { kind: "reused", report: last };

    if (deps.unlimited?.(userKey)) return begin(input, target, () => {}, null);
    const hit = capHit(group);
    if (hit) return { kind: "busy", why: hit };
    // hold the place while the allowance is read, so parallel requests cannot pass the cap
    const at = now();
    runs.push(at);
    if (group !== undefined) groups.get(group)!.push(at);
    const giveBackPlace = () => {
      if (runs.includes(at)) runs.splice(runs.indexOf(at), 1);
      const g = group !== undefined ? groups.get(group) : undefined;
      if (g?.includes(at)) g.splice(g.indexOf(at), 1);
    };

    let use: Consumed;
    try {
      use = await deps.quota.use(userKey, target);
    } catch (e) {
      giveBackPlace();
      throw e;
    }
    if (!use.allowed) {
      giveBackPlace();
      return { kind: "limit", resetsAt: use.resetsAt };
    }

    return begin(input, target, giveBackPlace, use.repeat ? null : () => deps.quota.giveBack(userKey, target, use.period));
  }

  /** Runs (or queues) a check; on failure the cap place and the allowance are given back. */
  function begin(input: UtilityInput, target: string, giveBackPlace: () => void, giveBackUse: (() => Promise<void>) | null): VerifyOutcome {
    const queued = running >= limits.parallel;
    const result = (async () => {
      await slot();
      try {
        return await deps.run(input);
      } catch (e) {
        giveBackPlace();
        if (giveBackUse) await giveBackUse().catch(() => {});
        throw e;
      } finally {
        free();
        inFlight.delete(target);
      }
    })();
    inFlight.set(target, result);
    // callers may attach later; this keeps an early failure from being "unhandled"
    result.catch(() => {});
    return { kind: "started", queued, result };
  }

  /** A report of this target recent enough to be sent again for free, or null. */
  async function recent(input: UtilityInput): Promise<UtilityReport | null> {
    const last = await deps.latest(targetKey({ input }));
    return last && now() - Date.parse(last.createdAt) < limits.reuseHours * HOUR ? last : null;
  }

  return { request, recent, seed, busy: () => running + waiting.length };
}

export type Verifier = ReturnType<typeof createVerifier>;

/* ---------------- texts ---------------- */

/** Tiles with something to say first: found or conflicting, then missing, then nothing published. */
function keyTiles(report: UtilityReport, n: number): Tile[] {
  const { tiles } = utilityView(report);
  // on the bots, a project with no public repository is a red flag, not just "nothing to check"
  const github: Tile = tiles.github.tone === "none" ? { ...tiles.github, tone: "bad" } : tiles.github;
  const order = { ok: 0, bad: 0, warn: 1, none: 2 } as const;
  return [tiles.website, tiles.product, github, tiles.usage].sort((a, b) => order[a.tone] - order[b.tone]).slice(0, n);
}

/** The web report's tile colours as the bots' dots: found, missing or unclear, conflicting, nothing published. */
export const TONE_DOT: Record<Tone, string> = { ok: "🟢", warn: "🟡", bad: "🔴", none: "⚪" };

const tileLine = (t: Tile) => `${t.label}: ${t.value} (${t.detail.charAt(0).toLowerCase()}${t.detail.slice(1)})`;

export const verifyUrl = (id: string) => `https://www.useskeptic.com/app/verify/${id}`;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function verifyHtml(report: UtilityReport): string {
  const { verdict } = utilityView(report);
  return [
    `<b>Verify: ${escapeHtml(report.classification.label)}</b>`,
    escapeHtml(reportLabel(report)),
    escapeHtml(verdict.headline),
    "",
    ...keyTiles(report, 4).map((t) => `${TONE_DOT[t.tone]} ${escapeHtml(tileLine(t))}`),
    "",
    `<a href="${escapeHtml(verifyUrl(report.id))}">Full report on SKEPTIC</a>`,
    `<i>${DISCLAIMER}</i>`,
  ].join("\n");
}

/**
 * The result for X, in 280 characters and without a link. The target is named only by
 * token symbol: a website written out would become a link, which X charges far more for.
 */
/** `lead`: lines said first (why this became a Verify); the evidence lines make room for them. */
export function formatVerify(report: UtilityReport, lead: string[] = []): string {
  const { verdict } = utilityView(report);
  const symbol = cleanSymbol(report.sources?.token?.symbol ?? null);
  const head = [...lead, `Verify${symbol ? ` $${symbol}` : ""}: ${report.classification.label}`, verdict.headline];
  for (let n = 4; ; n--) {
    const text = [...head, ...keyTiles(report, n).map((t) => `${TONE_DOT[t.tone]} ${t.label}: ${t.value}`), DISCLAIMER].join("\n");
    if (xLength(text) <= MAX_LENGTH || n === 0) return text;
  }
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** `site` is "useskeptic.com" on Telegram and words without a domain on X (no links there). */
export function verifyText(o: Exclude<VerifyOutcome, { kind: "reused" } | { kind: "started" }>, site: string): string {
  if (o.kind === "limit") return `This month's free Verify is used. Try again from ${day(o.resetsAt)}, or run it on ${site}.`;
  if (o.why === "hour") return `Verify via bot is busy right now, try again in an hour or on ${site}.`;
  if (o.why === "group") return `This group's Verify checks for today are used, try again tomorrow or on ${site}.`;
  return `Verify via bot is busy today, try again tomorrow or on ${site}.`;
}

/** The text with the "Run Verify" button (HTML). */
export const offerHtml = (label: string, free: boolean) =>
  [
    `<b>Verify</b> ${escapeHtml(label)}: looks for public evidence that the product exists and is used. Takes 1–3 minutes.`,
    free ? "Verified in the last 24 hours: free, no monthly Verify used." : "Uses your monthly free Verify (1 a month).",
  ].join("\n");

export const CHECKING = "Checking… this takes 1–3 minutes.";
export const QUEUED = "Queued… other checks are running first. The result comes here, usually within a few minutes.";
export const VERIFY_FAILED = "Verify could not finish right now, so there is no result. Nothing was counted. Please try again later.";
export const VERIFY_OFF = "Verify is switched off for maintenance right now. Please try again later.";
