/**
 * Live Test scenario "public AI chat" (spec Part 2, B: the spec's own example).
 *
 *  1. Open the URL (bounded).
 *  2. Locate a chat input with heuristics (textarea / contenteditable / text box
 *     whose placeholder or label reads like a chat prompt; contact forms, search
 *     boxes, e-mail, wallet-address fields are excluded).
 *  3. Submit one safe prompt, a small sum with random numbers (Enter, then a nearby
 *     send button if needed).
 *  4. Wait (bounded) for new text that was not on the page before, is not the prompt
 *     echo and contains the answer. The answer is not in the prompt, so an echo, a
 *     conversation title, a notice or a consent dialog can never pass for a reply.
 *  5. Capture screenshots before and after, and the response text.
 *
 * No login, no wallet connection, no form other than the chat input, no
 * clicks except one same-site "start chat" button and the send button.
 *
 * Browser-side code is passed as strings: the dev/CLI transpilers inject helper
 * calls into function bodies, which do not exist inside the page.
 */
import { randomInt } from "node:crypto";
import type { Page } from "playwright";
import type { SandboxState } from "./sandbox";
import { siteOf } from "./sandbox";
import type { LiveTestReason } from "./types";

const PROMPT_START = "Hello! This is an automated availability test by SKEPTIC.";

export type Challenge = { prompt: string; answer: string };

/** A question whose answer does not appear in it. The numbers differ on every run. */
export function newChallenge(): Challenge {
  for (;;) {
    const a = randomInt(112, 480);
    const b = randomInt(112, 480);
    const answer = String(a + b);
    // the prompt is compared without spaces, so the answer must not appear across the two numbers
    if (`${a}${b}`.includes(answer)) continue;
    return { prompt: `${PROMPT_START} What is ${a} + ${b}? Please reply with one short sentence that includes the result in digits.`, answer };
  }
}

/** True when the text states the answer as a number of its own (not inside a longer one). */
export function hasAnswer(text: string, answer: string): boolean {
  return new RegExp(`(?<![\\d.,])${answer}(?![\\d]|[.,]\\d)`).test(text);
}

export const TESTED_FEATURE = "Public AI chat: submit a text prompt and receive a reply";

const T = { goto: 25_000, settle: 8_000, response: 45_000, stableMs: 4_000, poll: 1_000 };

export type ScenarioOutcome = {
  prompt: string;
  reason: LiveTestReason;
  summary: string;
  finalUrl: string | null;
  input: string | null;
  submittedWith: string | null;
  response: string | null;
  /** The new text contains the answer to the test question. */
  answered: boolean | null;
  responseSeconds: number | null;
  screenshotBefore: Buffer | null;
  screenshot: Buffer | null;
};

const WALLET_GATE = /\b(connect (your )?wallet|select (a )?wallet|wallet not connected|phantom|solflare)\b/i;
const LOGIN_GATE = /\b(sign in|log in|login|sign up|create (an |your )?account|continue with (google|apple|email|github)|please (log|sign) in)\b/i;
const BOT_WALL = /\b(just a moment|attention required|verify you are human|checking your browser|security checkpoint|captcha|are you a robot|access denied)\b/i;
/** A dialog asking to accept terms, privacy or cookie rules. Tests never accept them. */
export const CONSENT_GATE = /\b(by (clicking|continuing|using)|(you|i) (agree|accept|consent)|(agree|accept|consent) to|accept (all|cookies))\b/i;
const ERROR_REPLY = /\b(something went wrong|an error occurred|error occurred|internal server error|try again later|rate limit|too many requests|quota|insufficient (credits|balance)|out of credits|upgrade (your plan|to)|network error|failed to (fetch|send|load)|service unavailable|not available in your (region|country))\b/i;
const UI_NOISE = /^(thinking|typing|loading|generating|stop( generating)?|regenerate|copy|retry|share|like|dislike|edit|send|new chat|\.{1,3}|…)\W*$/i;

const FIND_INPUT = `(() => {
  const CHAT = /message|ask|chat|prompt|question|talk to|say something|type here|type your|write|query|anything|reply/i;
  const BAD = /search|e-?mail|password|subscribe|newsletter|wallet|address|amount|phone|code|contract|mint|\\bca\\b|username|first name|last name|your name|coupon|promo|filter|token/i;
  document.querySelectorAll('[data-skeptic-target]').forEach(e => e.removeAttribute('data-skeptic-target'));
  const els = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""], [role="textbox"], input:not([type]), input[type="text"], input[type="search"]'));
  let best = null, bestScore = 0, bestHint = '';
  for (const el of els) {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    if (r.width < 120 || r.height < 16 || st.visibility === 'hidden' || st.display === 'none' || el.disabled || el.readOnly) continue;
    if (el.parentElement && el.parentElement.closest('[contenteditable="true"],[contenteditable=""]')) continue;
    const ph = el.querySelector ? el.querySelector('[data-placeholder]') : null;
    const hint = [el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.getAttribute('name'), el.id, el.getAttribute('data-placeholder'), ph && ph.getAttribute('data-placeholder'), el.getAttribute('title')].filter(Boolean).join(' | ');
    let s = 0;
    if (CHAT.test(hint)) s += 5;
    if (BAD.test(hint) && !/ask|chat|message|prompt/i.test(hint)) s -= 10;
    if (el.tagName === 'TEXTAREA' || el.isContentEditable) s += 3;
    if (r.width > 400) s += 1;
    if (r.top > innerHeight * 0.4) s += 1;
    const form = el.closest('form');
    if (form && form.querySelector('input[type="email"], input[type="password"], input[type="tel"]')) s -= 6;
    if (s > bestScore) { best = el; bestScore = s; bestHint = hint; }
  }
  if (!best || bestScore < 3) return null;
  best.setAttribute('data-skeptic-target', '1');
  return { tag: best.tagName.toLowerCase(), editable: !!best.isContentEditable, hint: bestHint.slice(0, 200), score: bestScore };
})()`;

const FIND_SEND = `(() => {
  const target = document.querySelector('[data-skeptic-target]');
  if (!target) return null;
  document.querySelectorAll('[data-skeptic-send]').forEach(e => e.removeAttribute('data-skeptic-send'));
  const tr = target.getBoundingClientRect();
  let node = target.parentElement, best = null, bestScore = 0;
  for (let depth = 0; node && depth < 6 && !best; depth++, node = node.parentElement) {
    for (const b of Array.from(node.querySelectorAll('button, [role="button"], input[type="submit"]'))) {
      const r = b.getBoundingClientRect();
      if (r.width < 8 || r.height < 8 || b.disabled || b.getAttribute('aria-disabled') === 'true') continue;
      const label = [b.getAttribute('aria-label'), b.getAttribute('title'), b.getAttribute('data-testid'), b.textContent, b.getAttribute('value')].filter(Boolean).join(' ').trim();
      if (/attach|upload|file|image|voice|mic|record|wallet|login|log in|sign|menu|settings|model|stop/i.test(label)) continue;
      let s = 0;
      if (/send|submit|ask|generate|\\bgo\\b|run|→|➤|➔/i.test(label)) s += 4;
      if (b.getAttribute('type') === 'submit') s += 2;
      if (!label && b.querySelector('svg')) s += 1;
      if (Math.abs((r.top + r.height / 2) - (tr.top + tr.height / 2)) < Math.max(80, tr.height)) s += 1;
      if (s > bestScore) { best = b; bestScore = s; }
    }
  }
  if (!best || bestScore < 2) return null;
  best.setAttribute('data-skeptic-send', '1');
  return ([best.getAttribute('aria-label'), best.textContent].filter(Boolean).join(' ').trim() || 'icon button').slice(0, 80);
})()`;

const FIND_START = `(() => {
  const RE = /^(start( a)? chat|chat now|try (it|now|for free)|start chatting|launch (app|chat)|open (app|chat)|talk to [a-z]+|chat)$/i;
  for (const el of Array.from(document.querySelectorAll('a, button, [role="button"]'))) {
    const t = (el.textContent || '').trim();
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || !RE.test(t)) continue;
    el.setAttribute('data-skeptic-start', '1');
    return { text: t.slice(0, 60), href: el.getAttribute('href') };
  }
  return null;
})()`;

const LINES = `(document.body ? document.body.innerText : '').split('\\n').map(s => s.trim()).filter(Boolean)`;
const INPUT_VALUE = `(() => { const t = document.querySelector('[data-skeptic-target]'); return t ? (t.value !== undefined ? t.value : t.textContent) || '' : null; })()`;

function wait(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function counts(lines: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lines) m.set(l, (m.get(l) ?? 0) + 1);
  return m;
}

/** Lines present now that were not present before (multiset difference), minus prompt echo, churn and UI noise. */
export function newText(before: Map<string, number>, churn: Set<string>, now: string[], { prompt: asked, answer }: Challenge): string {
  const left = new Map(before);
  const out: string[] = [];
  const prompt = asked.toLowerCase();
  // When the app echoes the prompt as a message, the reply is what follows it;
  // this drops UI that re-rendered elsewhere (sidebars after an SPA route change).
  // Compared loosely (letters and digits only): apps restyle quotes and punctuation.
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const promptHead = norm(PROMPT_START);
  let echo = -1;
  now.forEach((l, i) => {
    if (norm(l).includes(promptHead)) echo = i;
  });
  for (const l of echo >= 0 ? now.slice(echo + 1) : now) {
    const n = left.get(l) ?? 0;
    if (n > 0) {
      left.set(l, n - 1);
      continue;
    }
    const low = l.toLowerCase();
    if (churn.has(l) || UI_NOISE.test(l)) continue;
    if (/^[\d\s.,:%$+\-/]+$/.test(l) && !hasAnswer(l, answer)) continue;
    if (prompt.includes(low) || low.includes(prompt) || norm(asked).includes(norm(l)) || norm(l).includes(promptHead)) continue;
    out.push(l);
  }
  return out.join("\n");
}

function words(s: string): number {
  return (s.match(/\p{L}{2,}/gu) ?? []).length;
}

async function lines(page: Page): Promise<string[]> {
  return (await page.evaluate(LINES).catch(() => [])) as string[];
}

async function shot(page: Page): Promise<Buffer | null> {
  return page.screenshot({ type: "png", fullPage: false, timeout: 8_000, animations: "disabled" }).catch(() => null);
}

export async function runAiChat(page: Page, state: SandboxState, url: string, log: (l: string) => void): Promise<ScenarioOutcome> {
  const challenge = newChallenge();
  const { prompt, answer } = challenge;
  const out: ScenarioOutcome = {
    prompt,
    reason: "internal_error",
    summary: "",
    finalUrl: null,
    input: null,
    submittedWith: null,
    response: null,
    answered: null,
    responseSeconds: null,
    screenshotBefore: null,
    screenshot: null,
  };
  const done = async (reason: LiveTestReason, summary: string) => {
    out.reason = reason;
    out.summary = summary;
    out.finalUrl ??= page.url() && page.url() !== "about:blank" ? page.url() : null;
    out.screenshot ??= out.finalUrl ? await shot(page) : null;
    log(`Result: ${reason} — ${summary}`);
    return out;
  };

  // 1. Open
  log(`Opening ${url}`);
  let status: number | null = null;
  try {
    const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: T.goto });
    status = res?.status() ?? null;
  } catch (e) {
    const msg = (e as Error).message.split("\n")[0];
    log(`Navigation failed: ${msg}`);
    const refused = state.proxy?.stats.refused.find((r) => r.target.startsWith(new URL(url).hostname));
    if (state.offsiteNavigation) return done("offsite_redirect", `The page redirected away from the tested site (${state.offsiteNavigation.slice(0, 120)}); the sandbox does not follow it.`);
    if (refused && /private|reserved|local|port/.test(refused.why)) return done("blocked_target", `Refused for safety: ${refused.why}.`);
    if (refused || /ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_TUNNEL|ERR_ADDRESS|ERR_SSL|ERR_CERT|ERR_EMPTY_RESPONSE/.test(msg)) {
      return done("unreachable", `The site could not be reached (${refused?.why ?? msg.replace(/^page\.goto:\s*/, "").slice(0, 120)}).`);
    }
    if (/Timeout/i.test(msg)) return done("timeout", `The page did not load within ${T.goto / 1000}s.`);
    return done("unreachable", `The page could not be opened (${msg.slice(0, 120)}).`);
  }
  log(`Loaded: HTTP ${status ?? "?"} at ${page.url()}`);
  out.finalUrl = page.url();
  if (siteOf(page.url()) !== siteOf(url)) return done("offsite_redirect", `The page ended on a different site (${page.url().slice(0, 120)}).`);

  await page.waitForLoadState("networkidle", { timeout: T.settle }).catch(() => log(`Network still busy after ${T.settle / 1000}s; continuing`));
  await wait(1_500);
  const title = await page.title().catch(() => "");
  const startText = (await lines(page)).join("\n").slice(0, 5_000);
  if (BOT_WALL.test(title) || (BOT_WALL.test(startText) && startText.length < 600)) {
    return done("bot_wall", `Bot protection blocked the automated browser (page title "${title.slice(0, 80)}").`);
  }
  if (status && status >= 400) return done("http_error", `The page answered HTTP ${status}.`);

  // 2. Locate the chat input
  type Found = { tag: string; editable: boolean; hint: string; score: number } | null;
  let found = (await page.evaluate(FIND_INPUT).catch(() => null)) as Found;
  if (!found) {
    const start = (await page.evaluate(FIND_START).catch(() => null)) as { text: string; href: string | null } | null;
    if (start && (!start.href || start.href.startsWith("#") || siteOf(new URL(start.href, page.url()).toString()) === siteOf(url))) {
      log(`No chat input on the first screen; clicking same-site "${start.text}"`);
      await page.locator("[data-skeptic-start]").first().click({ timeout: 5_000 }).catch(() => {});
      await page.waitForLoadState("networkidle", { timeout: T.settle }).catch(() => {});
      await wait(1_500);
      found = (await page.evaluate(FIND_INPUT).catch(() => null)) as Found;
      out.finalUrl = page.url();
    }
  }
  if (!found) {
    const text = (await lines(page)).join("\n").slice(0, 8_000);
    if (WALLET_GATE.test(text)) return done("wallet_required", "No chat input was found and the page asks to connect a wallet. Wallet connections are never made.");
    if (LOGIN_GATE.test(text) && text.length < 3_000) return done("login_required", "No chat input was found and the page asks to sign in. Tests never log in.");
    return done("feature_not_found", "No public chat input was found on the page.");
  }
  out.input = `${found.editable ? "contenteditable" : found.tag}${found.hint ? ` (${found.hint})` : ""}`;
  log(`Chat input found: ${out.input}, score ${found.score}`);

  // 3. Baseline: two samples 2s apart; lines that change on their own are churn.
  const s1 = await lines(page);
  await wait(2_000);
  const s2 = await lines(page);
  const before = counts(s2);
  const s1set = new Set(s1);
  const churn = new Set([...s2.filter((l) => !s1set.has(l)), ...s1.filter((l) => !before.has(l))]);
  if (churn.size) log(`${churn.size} line(s) change on their own and are ignored`);
  out.screenshotBefore = await shot(page);

  // 4. Submit
  const input = page.locator("[data-skeptic-target]").first();
  try {
    await input.click({ timeout: 5_000 });
    if (found.editable) await page.keyboard.type(prompt, { delay: 5 });
    else await input.fill(prompt, { timeout: 5_000 });
    log(`Typed the test prompt`);
  } catch (e) {
    return done("submit_failed", `The chat input could not be used (${(e as Error).message.split("\n")[0].slice(0, 120)}).`);
  }
  await page.keyboard.press("Enter");
  out.submittedWith = "Enter key";
  const submittedAt = Date.now();
  log(`Pressed Enter`);
  await wait(2_500);
  const stillThere = ((await page.evaluate(INPUT_VALUE).catch(() => null)) as string | null) ?? "";
  if (stillThere.includes("availability test") && !newText(before, churn, await lines(page), challenge)) {
    const send = (await page.evaluate(FIND_SEND).catch(() => null)) as string | null;
    if (send) {
      await page.locator("[data-skeptic-send]").first().click({ timeout: 5_000 }).catch(() => {});
      out.submittedWith = `send button "${send}"`;
      log(`Prompt was still in the input; clicked send button "${send}"`);
    } else {
      log(`Prompt still in the input and no send button identified`);
    }
  }

  // 5. Wait for a response that answers the question and stops changing. Other new text
  // (a notice, "searching…", a first greeting) does not end the wait.
  let last = "";
  let lastChange = Date.now();
  const deadline = submittedAt + T.response;
  while (Date.now() < deadline) {
    if (state.limitReached) break;
    if (siteOf(page.url()) !== siteOf(url)) return done("offsite_redirect", `Submitting moved the page to another site (${page.url().slice(0, 120)}).`);
    const now = newText(before, churn, await lines(page), challenge);
    if (now !== last) {
      last = now;
      lastChange = Date.now();
    } else if (hasAnswer(now, answer) && Date.now() - lastChange >= T.stableMs) {
      break;
    }
    await wait(T.poll);
  }
  out.finalUrl = page.url();
  out.screenshot = await shot(page);
  const response = last.trim();
  if (response) {
    // Lead with the line(s) that carry the answer; keep the rest as context.
    const all = response.split("\n");
    const hit = all.filter((l) => hasAnswer(l, answer));
    out.response = (hit.length && hit.length < all.length
      ? `${hit.join("\n")}\n\n[other new text on the page]\n${all.filter((l) => !hit.includes(l)).join("\n")}`
      : response
    ).slice(0, 2_000);
    out.responseSeconds = Math.round((lastChange - submittedAt) / 100) / 10;
    out.answered = hasAnswer(response, answer);
    log(`New text after submission (${response.length} chars): ${response.slice(0, 200).replace(/\n/g, " ⏎ ")}`);
  }

  if (out.answered) return done("response_received", `A reply appeared ${out.responseSeconds}s after the prompt and correctly answers the test question (${answer}).`);
  if (state.limitReached) return done("request_limit", "The sandbox request limit was reached before a response appeared.");
  if (!response || words(response) < 3) {
    if (/login|signin|sign-in|auth/i.test(new URL(page.url()).pathname)) return done("login_required", "Submitting the prompt led to a sign-in page. Tests never log in.");
    return done("no_response", `No new reply appeared within ${T.response / 1000}s of submitting the prompt.`);
  }
  if (WALLET_GATE.test(response) && response.length < 600) return done("wallet_required", "Submitting the prompt asked for a wallet connection instead of replying.");
  if (CONSENT_GATE.test(response) && response.length < 1_500) return done("consent_required", "The site asked to accept its terms, privacy or cookie rules before replying. Tests never accept them.");
  if (LOGIN_GATE.test(response) && response.length < 600) return done("login_required", "Submitting the prompt asked to sign in instead of replying.");
  if (ERROR_REPLY.test(response) && response.length < 600) return done("error_response", `The application answered with an error or limit message: "${response.slice(0, 160)}".`);

  return done(
    "unconfirmed_response",
    `New text appeared after the prompt, but it does not answer the test question (the result ${answer}), so it cannot be confirmed as a reply.`,
  );
}
