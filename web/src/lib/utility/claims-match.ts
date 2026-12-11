/**
 * Claim Verification: compares each product claim the project makes with the evidence
 * the other checks found.
 *
 * A claim written on the website ("autonomous AI trading agent", "staking", "open-source
 * SDK"…) is matched to the kinds of evidence that can bear on it:
 *   - code claims (open source, SDK, API, repository) → GitHub Intelligence
 *   - on-chain claims (staking, swap, launchpad, protocol…) → on-chain program activity
 *   - any product claim → an app or demo page reachable (the product exists)
 *   - a passed Live Test of an AI chat → AI / chat / assistant claims
 *
 * Related evidence makes a claim "partial": the product the claim is about exists, but
 * the claimed function itself was not exercised. Only direct evidence makes it
 * "supported" (a public repository for an open-source claim, a passed Live Test for the
 * tested function). Performance claims (returns, APY, accuracy, autonomy) are never
 * supported by public data and say so. A missing piece of evidence never contradicts a
 * claim on its own; contradictions come only from the checks themselves.
 */
import type { CheckResult, Claim, LiveTestResult } from "./types";

const CODE = /\b(open[- ]?source|source code|sdk|api|github|repository|repo|library|smart contracts? (are )?(public|verified|audited))\b/i;
const OPEN_SOURCE = /\b(open[- ]?source|source code|public (code|repo))\b/i;
const ONCHAIN = /\b(stak(e|ing)|swap|dex|launchpad|liquidity|vault|lend(ing)?|borrow|bridge|nft|mint(ing)?|on-?chain|protocol|program|smart contract|yield|farm(ing)?|airdrop|burn)\b/i;
const AI_CHAT = /\b(ai|chat|assistant|chatbot|llm|gpt)\b/i;
const PERFORMANCE = /\b(\d+(\.\d+)?\s?%|apy|apr|returns?|profit\w*|performance|accura\w*|win rate|autonomous\w*|outperform\w*|guarantee\w*|alpha)\b/i;

type Found = { what: string; strength: "direct" | "related" };

function evidenceFor(claim: Claim, checks: CheckResult[], liveTest?: LiveTestResult): Found[] {
  const text = claim.claim;
  const check = (id: CheckResult["id"]) => checks.find((c) => c.id === id);
  const found: Found[] = [];

  const gh = check("github");
  if (CODE.test(text) && gh?.status === "evidence") {
    found.push({ what: "public, active code on GitHub", strength: OPEN_SOURCE.test(text) ? "direct" : "related" });
  }
  const oc = check("onchain");
  if (ONCHAIN.test(text) && oc?.status === "evidence") {
    found.push({ what: "a project-linked Solana program in use", strength: "related" });
  }
  const web = check("website");
  const appPage = web?.observations.find(
    (o) => o.weight === "supports" && /^(Application|Public demo) page reachable$/.test(o.label),
  );
  if (appPage) {
    found.push({ what: `a reachable ${appPage.label.startsWith("Public demo") ? "public demo" : "application"} page`, strength: "related" });
  }
  if (liveTest?.result === "passed" && AI_CHAT.test(text)) {
    found.push({ what: `a passed Live Test (${liveTest.testedFeature})`, strength: "direct" });
  }
  return found;
}

/** Updates the website's product claims in place with what the other checks found. */
export function matchClaims(claims: Claim[], checks: CheckResult[], liveTest?: LiveTestResult): void {
  for (const c of claims) {
    if (!c.id.startsWith("feature:")) continue;
    const said = c.basis.replace(/\s*Whether it works needs a Live Test \(check B\)\.?$/, "");
    const found = evidenceFor(c, checks, liveTest);
    const perf = PERFORMANCE.test(c.claim);
    const perfNote = perf
      ? " Performance, returns or autonomy cannot be established from public data."
      : " The claimed function itself was not exercised.";

    if (found.some((f) => f.strength === "direct") && !perf) {
      c.status = "supported";
      c.basis = `${said} Direct evidence: ${found.map((f) => f.what).join("; ")}.`.trim();
    } else if (found.length) {
      c.status = "partial";
      c.basis = `${said} Related evidence: ${found.map((f) => f.what).join("; ")}.${perfNote}`.trim();
    } else {
      c.status = "untestable";
      c.basis = `${said} No independent evidence for this claim was found in the website, GitHub or on-chain checks.${perf ? " Performance, returns or autonomy cannot be established from public data." : ""}`.trim();
    }
  }
}

export const isPerformanceClaim = (claim: string) => PERFORMANCE.test(claim);
