/**
 * The X bot's decisions: which mentions to answer, with what, and never twice.
 * Everything that reads or writes the outside world comes in through `BotDeps`, so a dry
 * run and the tests use the same code as the real bot.
 */
import type { Consumed } from "../usage";
import { EVM_CHAINS, evmRef } from "../chains";
import { InvestigateError } from "../investigate";
import type { AnyReport } from "../investigate/any";
import type { Resolved } from "../investigate/evm/resolve";
import { evmCandidates, hasEvmInput } from "./find-evm";
import { findMints, type Mention, type Post, type ResolvePair } from "./find-mint";
import { alsoListedLine, formatScan, limitReached, NO_CA, NO_CA_EVM, NOT_A_TOKEN, notListedEvm, UNAVAILABLE, UNAVAILABLE_ANY } from "./reply";
import type { BotStore, ReplyKind } from "./store";
import type { MentionsFrom, XAccount } from "./x-client";
import { findVerifyTarget, formatVerify, linkKinds, verifyText, type AddressKind, type Verifier } from "./verify";
import { type FindSite, isStrong, otherChainSentence, othersLine, sourceLine } from "./site";
import { XError, XPauseError } from "./x-error";

/** Addresses tried per mention: some may be wallets, and each try reads Solana. */
const MAX_TRIES = 3;
/** Times a mention is tried when Solana or DexScreener cannot be read. */
const MAX_ATTEMPTS = 3;
/** Replies one person can cause per UTC day, of any kind (repeats of a token are free scans). */
export const MAX_PER_PERSON = 10;
const HOUR_MS = 3_600_000;

export type BotDeps = {
  account: XAccount;
  store: BotStore;
  maxRepliesPerHour: number;
  mentions(from: MentionsFrom): Promise<Mention[]>;
  post(text: string, toPostId: string): Promise<string>;
  /** A token ref: a Solana mint, or "<chain>:<address>" for an EVM token. */
  scan(ref: string): Promise<{ report: AnyReport; fresh: boolean }>;
  quota: {
    use(authorId: string, mint: string): Promise<Consumed>;
    giveBack(authorId: string, mint: string, period: string): Promise<void>;
  };
  /** Called for each newly built report, once its reply is out. */
  record(report: AnyReport): Promise<void>;
  resolvePair: ResolvePair;
  log(message: string): void;
  /** True once the process was asked to stop: finish the current mention, start no other. */
  stopped?(): boolean;
  /** Looks for a project website's token (Investigate from a website). */
  findSite?: FindSite;
  /** "verify" mentions, and websites without a token, run Proof of Utility; without this they are read as a token scan. */
  verify?: { verifier: Verifier; addressKind: AddressKind; off(): Promise<boolean> };
  /** EVM chains (Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain, Elysium); answered only while on() says so. */
  evm?: { on(): Promise<boolean>; resolve(input: string): Promise<Resolved | null> };
};

type Answer = { kind: ReplyKind; text: string; mint: string | null; fresh?: AnyReport; undo?: () => Promise<void> };

/**
 * X copies the names in a conversation into every reply below it, so most "mentions"
 * after the first are people talking to each other, or to the bot's answer. Those count
 * only when the bot is named again inside the text, or when someone answers the bot
 * itself with another address.
 */
export function isSummons({ post, parent }: Mention, bot: XAccount): boolean {
  if (post.authorId === bot.id) return false;
  if (!parent) return true;
  const named = new RegExp(`(?<![A-Za-z0-9_])@${bot.username}(?![A-Za-z0-9_])`, "i");
  if (parent.authorId !== bot.id && !named.test(parent.text)) return true;
  return named.test(post.text.replace(/^(\s*@[A-Za-z0-9_]+)+/, ""));
}

/** The word "verify" in the mention's own text, outside the names it starts with. */
export const asksVerify = (text: string) => /(?<![\w/.-])\/?verify(?![\w-])/i.test(text.replace(/^(\s*@[A-Za-z0-9_]+)+/, ""));

/**
 * Verify when the mention says "verify", or when the mention and the post it answers
 * show a project website or GitHub link but no CA or token page. Otherwise Investigate.
 */
export function wantsVerify(m: Mention): boolean {
  return asksVerify(m.post.text) || siteOnly(m) !== null;
}

/** The post (mention, else the post it answers) with a project website, when neither shows a CA or token page. */
export function siteOnly({ post, parent }: Mention): Post | null {
  const posts = parent ? [post, parent] : [post];
  const kinds = posts.map(linkKinds);
  if (kinds.some((k) => k.token)) return null;
  const i = kinds.findIndex((k) => k.site);
  return i < 0 ? null : posts[i];
}

/** No links on X: the website is named in words. */
const SITE_WORDS = "the SKEPTIC website";
export const NO_VERIFY_TARGET = "Nothing to verify found in this post. Tag me again with a website or GitHub repo, or with \"verify\" and a token CA or program id.";
export const VERIFY_UNAVAILABLE = "Verify could not finish right now, so there is no result. Nothing was counted. Please tag me again later.";
export const X_VERIFY_OFF = "Verify is switched off for maintenance right now. Please tag me again later.";

const midnightUtc = () => new Date(new Date().setUTCHours(0, 0, 0, 0));

export function createBot(deps: BotDeps) {
  const { account, store, log } = deps;
  // Read once from X (each read costs money), then worked through in order.
  let queue: Mention[] = [];
  let attempts = 0;

  async function hasToken(m: Mention, evmOn: boolean): Promise<boolean> {
    if (evmOn && hasEvmInput(m.post)) return true;
    for await (const mint of findMints({ post: m.post, parent: null }, deps.resolvePair)) if (mint) return true;
    return false;
  }

  /** What to say, or null to stay silent. Throws when the data could not be read. */
  const evmIsOn = async () => (deps.evm ? await deps.evm.on().catch(() => false) : false);

  async function answer(m: Mention): Promise<Answer | null> {
    const { authorId } = m.post;
    const evmOn = await evmIsOn();
    if (!isSummons(m, account) && !(m.parent?.authorId === account.id && authorId !== account.id && (await hasToken(m, evmOn)))) return null;
    const today = midnightUtc();
    if ((await store.countReplies({ since: today, authorId })) >= MAX_PER_PERSON) return null;

    // "verify" goes straight to Verify; a website is first searched for its token
    if (deps.verify && asksVerify(m.post.text)) return verifyAnswer(m, deps.verify, today);
    // an EVM token page (a Basescan link, say) is a token, not a project website
    const evmIn = evmOn && (hasEvmInput(m.post) || (!!m.parent && hasEvmInput(m.parent)));
    const site = evmIn ? null : siteOnly(m);
    if (site) {
      const found = await fromSite(m, site, today);
      if (!found || !("lead" in found)) return found;
      if (deps.verify) return verifyAnswer(m, deps.verify, today, found.lead);
    }

    if (evmIn) {
      const a = await evmAnswer(m, today);
      if (a !== undefined) return a;
    }

    let tries = 0;
    for await (const mint of findMints(m, deps.resolvePair)) {
      if (++tries > MAX_TRIES) break;
      const a = await scanOne(m, mint, today);
      if (a !== undefined) return a;
    }
    return tries ? { kind: "not_a_token", text: NOT_A_TOKEN, mint: null } : { kind: "no_ca", text: evmOn ? NO_CA_EVM : NO_CA, mint: null };
  }

  /**
   * EVM addresses and token links in the mention, then in the post it answers. X has no
   * buttons to ask which chain, so an address listed on several chains is checked on the one
   * with the most DexScreener liquidity, and the reply names the others. Undefined when no
   * input is an EVM token (the Solana search runs next).
   */
  async function evmAnswer(m: Mention, today: Date): Promise<Answer | null | undefined> {
    const inputs = [m.post, ...(m.parent ? [m.parent] : [])].flatMap(evmCandidates).slice(0, MAX_TRIES);
    let unlisted = false;
    for (const input of inputs) {
      const found = await deps.evm!.resolve(input);
      if (!found) continue;
      if (!found.tokens.length) {
        unlisted = true;
        continue;
      }
      const [best, ...others] = [...found.tokens].sort((a, b) => b.liquidityUsd - a.liquidityUsd);
      const extra = others.length ? [alsoListedLine(others.map((t) => EVM_CHAINS[t.chain].name))] : [];
      const a = await scanOne(m, evmRef(best.chain, best.address), today, extra);
      if (a !== undefined) return a;
    }
    return unlisted ? { kind: "not_a_token", text: notListedEvm(), mint: null } : undefined;
  }

  /**
   * One token checked with the author's daily allowance. Undefined when the address is
   * not a token (a wallet: the next address may be the token); throws when the chain could not be read.
   */
  async function scanOne(m: Mention, mint: string, today: Date, extra: string[] = []): Promise<Answer | null | undefined> {
    const { authorId } = m.post;
    const use = await deps.quota.use(authorId, mint);
    if (!use.allowed) {
      const told = await store.countReplies({ since: today, authorId, kind: "limit" });
      return told ? null : { kind: "limit", text: limitReached(use.limit), mint };
    }
    const undo = async () => {
      if (!use.repeat) await deps.quota.giveBack(authorId, mint, use.period);
    };
    try {
      const { report, fresh } = await deps.scan(mint);
      return { kind: "scan", text: formatScan(report, { extra }), mint, undo, ...(fresh ? { fresh: report } : {}) };
    } catch (e) {
      await undo();
      if (!(e instanceof InvestigateError) || e.code === "rpc_unavailable") throw e;
      return undefined;
    }
  }

  /**
   * The token a project website shows (the first, if several), found on the page or through
   * a DexScreener profile listing the site. A token that only shares the site's name is not
   * checked. Without a token: { lead } for the Verify (a note about a token on another chain).
   */
  async function fromSite(m: Mention, site: Post, today: Date): Promise<Answer | null | { lead: string[] }> {
    const none = { lead: [] as string[] };
    if (!deps.findSite) return none;
    const input = await findVerifyTarget({ post: site, parent: null }, { resolvePair: deps.resolvePair, addressKind: async () => "mint" });
    if (!input?.url) return none;
    const lookup = await deps.findSite(input.url).catch(() => null);
    const other = otherChainSentence(lookup);
    if (!lookup?.ok) return { lead: other ? [other] : [] };
    const tokens = lookup.tokens.filter(isStrong);
    if (!tokens.length) return none;
    const extra = [sourceLine("that website", tokens[0]), ...(tokens.length > 1 ? [othersLine(tokens.length - 1)] : [])];
    return (await scanOne(m, tokens[0].mint, today, extra)) ?? none;
  }

  /** Verify runs inline: mentions are answered one at a time, so one run at most. */
  async function verifyAnswer(m: Mention, v: NonNullable<BotDeps["verify"]>, today: Date, lead: string[] = []): Promise<Answer | null> {
    const said = (text: string) => [...lead, text].join("\n");
    if (await v.off()) return { kind: "unavailable", text: said(X_VERIFY_OFF), mint: null };
    const input = await findVerifyTarget(m, { resolvePair: deps.resolvePair, addressKind: v.addressKind });
    if (!input) return { kind: "no_ca", text: said(NO_VERIFY_TARGET), mint: null };
    const o = await v.verifier.request({ userKey: `x:${m.post.authorId}`, input });
    if (o.kind === "limit" || o.kind === "busy") {
      const kind = o.kind === "limit" ? "verify_limit" : "verify_busy";
      // said once a day per person; after that the bot stays quiet
      if (await store.countReplies({ since: today, authorId: m.post.authorId, kind })) return null;
      return { kind, text: said(verifyText(o, SITE_WORDS)), mint: input.mint ?? null };
    }
    let report;
    try {
      report = o.kind === "reused" ? o.report : await o.result;
    } catch {
      return { kind: "unavailable", text: said(VERIFY_UNAVAILABLE), mint: null };
    }
    return { kind: "verify", text: formatVerify(report, lead), mint: input.mint ?? null };
  }

  async function send(m: Mention, a: Answer): Promise<void> {
    const postId = m.post.id;
    if (!(await store.claim({ postId, authorId: m.post.authorId, kind: a.kind, mint: a.mint }))) return;
    let replyId: string;
    try {
      replyId = await deps.post(a.text, postId);
    } catch (e) {
      await a.undo?.();
      if (e instanceof XPauseError) {
        await store.unclaim(postId);
        throw e;
      }
      await store.finish(postId, { status: "failed" });
      if (!(e instanceof XError)) throw e;
      log(`${postId}: not answered. ${e.message}`);
      return;
    }
    await store.finish(postId, { status: "posted", replyId });
    log(`${postId}: ${a.kind}${a.mint ? ` ${a.mint}` : ""}`);
    if (a.fresh) await deps.record(a.fresh);
  }

  async function handle(m: Mention): Promise<void> {
    if (await store.answered(m.post.id)) return;
    let a: Answer | null;
    try {
      a = await answer(m);
    } catch (e) {
      if (++attempts < MAX_ATTEMPTS) throw e;
      a = { kind: "unavailable", text: (await evmIsOn()) ? UNAVAILABLE_ANY : UNAVAILABLE, mint: null };
    }
    if (a) await send(m, a);
  }

  /**
   * One round: read new mentions when the last ones are done, then answer them oldest
   * first. Stops early at the hourly limit, and throws when something has to be tried
   * again; either way the rest waits for the next round.
   */
  async function tick(): Promise<void> {
    if ((await store.countReplies({ since: new Date(Date.now() - HOUR_MS) })) >= deps.maxRepliesPerHour) {
      log(`Hourly limit of ${deps.maxRepliesPerHour} replies reached, waiting.`);
      return;
    }
    if (!queue.length) {
      const sinceId = await store.get("since_id");
      let startTime = await store.get("started_at");
      if (!sinceId && !startTime) {
        // first run ever: old mentions are not answered
        startTime = new Date().toISOString();
        await store.set("started_at", startTime);
      }
      queue = await deps.mentions(sinceId ? { sinceId } : { startTime: startTime! });
    }
    while (queue.length && !deps.stopped?.()) {
      if ((await store.countReplies({ since: new Date(Date.now() - HOUR_MS) })) >= deps.maxRepliesPerHour) return;
      await handle(queue[0]);
      await store.set("since_id", queue[0].post.id);
      queue.shift();
      attempts = 0;
    }
  }

  return { tick };
}
