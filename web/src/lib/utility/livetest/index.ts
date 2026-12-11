/**
 * SKEPTIC Live Test — Proof of Utility check B (spec Part 2, "Basic live product
 * testing" and "SKEPTIC Live Test").
 *
 *   const result = await runLiveTest("https://example-ai-chat.app");
 *
 * One supported scenario in v1: a public AI chat application (ai-chat.ts).
 * Each run produces the spec's fields: tested URL, tested feature, execution
 * timestamp, result, screenshot and execution log (saved in the evidence store,
 * git-ignored), supporting evidence, testing limitations, verification conclusion.
 *
 * Outcomes are only PASSED or INCONCLUSIVE. A test that cannot run, or a site
 * that does not answer, is never evidence of fraud and never a contradiction.
 * One test runs at a time per process (a second request gets `busy`).
 */
import { randomUUID } from "node:crypto";
import { normalizeUrl } from "../http";
import { evidenceStore } from "../storage";
import { runAiChat, TESTED_FEATURE, type ScenarioOutcome } from "./ai-chat";
import { resolvePublic } from "./guard-proxy";
import { BrowserUnavailable, HardTimeout, withSandbox, type SandboxLimits, type SandboxState } from "./sandbox";
import type { LiveTestReason, LiveTestResult } from "./types";

export type { LiveTestResult } from "./types";

export const LIMITS: SandboxLimits = { maxRequests: 600, maxBytes: 60_000_000, totalMs: 100_000 };

/** Conditions every result documents. */
const CONDITIONS = [
  "Headless Chromium in a fresh, discarded browser context; no extensions, so no wallet extension; no login, no wallet connection, no transaction, no private keys.",
  `Limits: ${LIMITS.totalMs / 1000}s per test, ${LIMITS.maxRequests} requests, ${LIMITS.maxBytes / 1e6} MB transferred; downloads, permissions (camera, microphone, location, notifications) and popups refused.`,
  "Network: only public IP addresses on ports 80/443 through a guard proxy; localhost, private and link-local ranges refused; top-level navigation away from the tested site refused.",
];

const NOT_SHOWN =
  "A passed test verifies only the interaction observed under these conditions at this time. It says nothing about answer quality, the full capabilities of the AI system, who operates it, or whether it is connected to the token.";

const INCONCLUSIVE_NOTE =
  "INCONCLUSIVE means reliable testing was prevented. It is not evidence that the product does not work, and never a finding of fraud.";

let running = false;

function stamp(t0: number) {
  return (line: string, log: string[]) => log.push(`[+${((Date.now() - t0) / 1000).toFixed(1)}s] ${line}`);
}

export async function runLiveTest(rawUrl: string, opts: { store?: boolean } = {}): Promise<LiveTestResult> {
  const executedAt = new Date().toISOString();
  const t0 = Date.now();
  const id = `lt-${executedAt.slice(0, 10)}-${randomUUID().slice(0, 8)}`;
  const log: string[] = [];
  const add = stamp(t0);
  const L = (line: string) => add(line, log);

  const url = normalizeUrl(rawUrl);
  let outcome: ScenarioOutcome | null = null;
  let state: SandboxState | null = null;
  let reason: LiveTestReason = "internal_error";
  let summary = "";

  const early = (r: LiveTestReason, s: string) => {
    reason = r;
    summary = s;
    L(`Result: ${r} — ${s}`);
  };

  if (!url) {
    early("invalid_url", "Not a valid http(s) URL.");
  } else if (running) {
    early("busy", "Another Live Test is running; tests run one at a time.");
  } else {
    running = true;
    try {
      L(`Live Test ${id}, scenario ai-chat, target ${url}`);
      // Refuse unsafe targets before starting a browser at all.
      const u = new URL(url);
      const pre = await resolvePublic(u.hostname, Number(u.port || (u.protocol === "https:" ? 443 : 80)));
      if (!pre.ok && !/DNS lookup failed|did not resolve/.test(pre.why)) {
        early("blocked_target", `Refused for safety: ${pre.why}. Live Tests only open public sites.`);
      } else if (!pre.ok) {
        early("unreachable", `The site could not be reached (${pre.why}).`);
      } else {
        const r = await withSandbox(url, LIMITS, L, (page, st) => runAiChat(page, st, url, L));
        outcome = r.value;
        state = r.state;
        reason = outcome.reason;
        summary = outcome.summary;
      }
    } catch (e) {
      if (e instanceof BrowserUnavailable) early("browser_unavailable", `The test browser is not available: ${e.message}`);
      else if (e instanceof HardTimeout) early("timeout", e.message);
      else early("internal_error", `The test could not be completed (${(e as Error).message.split("\n")[0].slice(0, 160)}).`);
    } finally {
      running = false;
    }
  }

  const passed = reason === "response_received";
  const store = opts.store !== false ? evidenceStore() : null;
  const artifacts: LiveTestResult["artifacts"] = { screenshot: null, screenshotBefore: null, log: null };
  if (store) {
    if (outcome?.screenshot) artifacts.screenshot = await store.saveArtifact(`${id}-after.png`, outcome.screenshot).catch(() => null);
    if (outcome?.screenshotBefore) artifacts.screenshotBefore = await store.saveArtifact(`${id}-before.png`, outcome.screenshotBefore).catch(() => null);
  }

  const testedUrl = url ?? rawUrl;
  const finalUrl = outcome?.finalUrl ?? null;
  const evidence = [
    { label: "Tested URL", url: testedUrl },
    ...(finalUrl && finalUrl !== testedUrl ? [{ label: "Page after test", url: finalUrl }] : []),
    ...(artifacts.screenshot ? [{ label: "Screenshot after the test (evidence store)", url: artifacts.screenshot }] : []),
    ...(artifacts.screenshotBefore ? [{ label: "Screenshot before submitting (evidence store)", url: artifacts.screenshotBefore }] : []),
  ];

  const limitations = [...CONDITIONS, passed ? NOT_SHOWN : INCONCLUSIVE_NOTE];
  if (outcome) limitations.push(`One safe prompt was used: "${outcome.prompt}" The test passes only if a reply contains the correct result, so a product that answers but does not do this sum is INCONCLUSIVE.`);
  limitations.push("Text inside cross-site iframes and shadow DOM is not read; a reply rendered there is not seen.");

  const conclusion = passed
    ? `Functional evidence: the public AI chat at ${new URL(finalUrl ?? testedUrl).host} accepted the test prompt and answered it correctly under the documented test conditions (${executedAt}). This verifies the tested interaction only.`
    : `Inconclusive: ${summary} No conclusion is drawn about whether the product works.`;

  const result: LiveTestResult = {
    id,
    version: "livetest-v1",
    scenario: "ai-chat",
    testedUrl,
    finalUrl,
    testedFeature: TESTED_FEATURE,
    executedAt,
    durationMs: Date.now() - t0,
    result: passed ? "passed" : "inconclusive",
    reason,
    summary,
    interaction: {
      prompt: outcome?.prompt ?? "No prompt was sent.",
      input: outcome?.input ?? null,
      submittedWith: outcome?.submittedWith ?? null,
      response: outcome?.response ?? null,
      responseReferencesPrompt: outcome?.answered ?? null,
      responseSeconds: outcome?.responseSeconds ?? null,
    },
    artifacts,
    log,
    network: {
      requests: state?.requests ?? 0,
      blocked: state?.blocked ?? [],
      limitReached: Boolean(state?.limitReached || state?.proxy?.stats.byteLimitReached),
    },
    evidence,
    limitations,
    conclusion,
  };

  if (store) {
    artifacts.log = await store.saveArtifact(`${id}-log.txt`, [...log, "", `Result: ${result.result.toUpperCase()} (${reason})`, conclusion].join("\n")).catch(() => null);
    if (artifacts.log) result.evidence.push({ label: "Execution log (evidence store)", url: artifacts.log });
    await store.saveArtifact(`${id}.json`, JSON.stringify(result, null, 2)).catch(() => null);
  }
  return result;
}
