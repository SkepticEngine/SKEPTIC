/**
 * SKEPTIC Proof of Utility v1: checks A (website & app), C (GitHub), D (on-chain).
 * Check B (Live Test, ./livetest) runs only when requested with `liveTest`:
 *   true  → test the app/demo page check A found reachable, else the project website
 *   "url" → test that URL
 *
 *   const report = await proofOfUtility({ mint, url, github, programId });
 *   const report = await proofOfUtility({ url }, { liveTest: true });
 */
import { randomUUID } from "node:crypto";
import { matchClaims } from "./claims-match";
import { classify } from "./classify";
import { checkGithub } from "./github";
import { checkOnchain } from "./onchain";
import { discoverSources } from "./sources";
import { evidenceStore } from "./storage";
import type { CheckResult, Claim, DiscoveredSources, LiveTestResult, UtilityInput, UtilityReport } from "./types";
import { checkWebsite } from "./website";

export type { UtilityInput, UtilityReport } from "./types";

/** URL for `liveTest: true`: a reachable app or demo page from check A, else the supplied / first website. */
function liveTestTarget(website: CheckResult, input: UtilityInput, sources: DiscoveredSources): string | null {
  for (const label of ["Application page reachable", "Public demo page reachable"]) {
    const o = website.observations.find((x) => x.label === label && x.weight === "supports");
    if (o?.evidence[0]) return o.evidence[0].url;
  }
  return input.url ?? sources.websites[0]?.url ?? null;
}

export async function proofOfUtility(
  input: UtilityInput,
  opts: { store?: boolean; liveTest?: boolean | string } = { store: true },
): Promise<UtilityReport> {
  const started = Date.now();
  const createdAt = new Date().toISOString();
  const sources = await discoverSources(input);

  // Order matters: the website adds GitHub links and program ids; GitHub adds Anchor.toml programs.
  const website = await checkWebsite(sources);
  const github = await checkGithub(sources);
  const onchain = await checkOnchain(sources);

  let liveTest: LiveTestResult | undefined;
  if (opts.liveTest) {
    const target = typeof opts.liveTest === "string" ? opts.liveTest : liveTestTarget(website.check, input, sources);
    if (target) {
      const { runLiveTest } = await import("./livetest");
      liveTest = await runLiveTest(target, { store: opts.store });
    }
  }

  const checks = [website.check, github.check, onchain.check];
  const claims: Claim[] = [
    ...website.claims,
    ...github.claims,
    ...onchain.claims,
    liveTest?.result === "passed"
      ? {
          id: "functional",
          claim: "The product works when used",
          source: "implied by every product claim",
          status: "supported",
          basis: `Live Test passed: ${liveTest.testedFeature} (${liveTest.executedAt}). Only the tested interaction is verified.`,
        }
      : {
          id: "functional",
          claim: "The product works when used",
          source: "implied by every product claim",
          status: "untestable",
          basis: liveTest
            ? `Live Test inconclusive: ${liveTest.summary}`
            : opts.liveTest
              ? "A Live Test was requested but no website or app URL was available to test."
              : "Requires a Live Test (check B), which was not run for this report.",
        },
  ];

  // Claim Verification: compare the website's product claims with what the other checks found.
  matchClaims(claims, checks, liveTest);

  const report: UtilityReport = {
    id: `pou-${createdAt.slice(0, 10)}-${randomUUID().slice(0, 8)}`,
    version: "pou-v1",
    createdAt,
    input,
    sources,
    checks,
    claims,
    classification: classify(checks, claims, liveTest),
    limitations: [
      liveTest
        ? "Live Test (check B) supports one scenario, a public AI chat; it verifies only the tested interaction under the documented conditions."
        : "No Live Test (check B) was run for this report, so FUNCTIONAL EVIDENCE FOUND cannot be reached; PARTIAL EVIDENCE is the highest result.",
      "Results describe what was observed at the recorded time only.",
      "SKEPTIC never labels a project fraudulent because a check could not run.",
      ...sources.notes,
    ],
    durationMs: Date.now() - started,
    ...(liveTest ? { liveTest } : {}),
  };
  if (opts.store !== false) await evidenceStore().save(report);
  return report;
}
