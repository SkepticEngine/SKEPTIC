/**
 * Overall Proof of Utility classification (spec Part 2, "Verification classifications").
 *
 * Rules, applied in order:
 *  1. CONTRADICTORY EVIDENCE — any check observed a result that conflicts with a
 *     specific claim (listed site is parked / 404, linked repo does not exist,
 *     claimed program is not deployed).
 *  2. FUNCTIONAL EVIDENCE FOUND — a supported function was successfully tested.
 *     Returned ONLY when a Live Test (check B, livetest/) ran a supported scenario
 *     and its result is "passed". Nothing else reaches this label: a reachable app
 *     page, active GitHub or program activity shows a product exists and is used,
 *     not that a feature works under test. A Live Test is optional per report.
 *     A passed Live Test does not override rule 1: a specific conflict elsewhere
 *     is still reported (the pass is named in the reason).
 *     A Live Test that was INCONCLUSIVE never lowers a label and is never a
 *     contradiction: it counts only as a check that was prevented (rule 4).
 *  3. PARTIAL EVIDENCE — at least one claim has supporting evidence (product page
 *     reachable, active public code, a project-linked program in use). The claim
 *     that the product works stays unverified, so this is the v1 ceiling.
 *  4. INCONCLUSIVE — nothing supports a claim AND at least one check that could
 *     have was prevented (timeout, bot wall, rate limit, server error), including
 *     a requested Live Test that could not complete (feature not found, login or
 *     wallet required, unreachable, blocked by the sandbox, no reply in time).
 *  5. UNVERIFIED — checks ran (or there was nothing to check) and the available
 *     evidence is insufficient.
 *
 * A project is never labelled fraudulent. INCONCLUSIVE and UNVERIFIED say what
 * could not be established, not that the project is fake.
 */
import type { CheckResult, Claim, LiveTestResult, UtilityReport } from "./types";

export function classify(checks: CheckResult[], claims: Claim[], liveTest?: LiveTestResult): UtilityReport["classification"] {
  const by = (s: CheckResult["status"]) => checks.filter((c) => c.status === s);
  const supported = claims.filter((c) => c.status === "supported" && !c.id.startsWith("website:") && c.id !== "functional");
  const contradicted = claims.filter((c) => c.status === "contradicted");
  const livePassed = liveTest?.result === "passed";

  if (by("contradiction").length) {
    return {
      label: "CONTRADICTORY EVIDENCE",
      reason:
        `Observed results conflict with specific claims: ${contradicted.map((c) => `${c.claim} (${c.basis.replace(/\.$/, "")})`).join("; ")}.` +
        (supported.length ? ` Other claims do have supporting evidence: ${supported.map((c) => c.claim).join(", ")}.` : "") +
        (livePassed ? ` The Live Test passed: ${liveTest.summary}` : "") +
        " This is a conflict with a claim, not a finding of fraud.",
    };
  }
  if (livePassed) {
    return {
      label: "FUNCTIONAL EVIDENCE FOUND",
      reason:
        `A supported function was successfully tested: ${liveTest.testedFeature} at ${liveTest.finalUrl ?? liveTest.testedUrl} (${liveTest.executedAt}). ${liveTest.summary} ` +
        (supported.length ? `Other supporting evidence: ${supported.map((c) => c.claim).join(", ")}. ` : "") +
        "This verifies only the tested interaction under the documented conditions, not quality or full capabilities.",
    };
  }
  const liveNote = liveTest ? ` The Live Test was inconclusive: ${liveTest.summary}` : " No Live Test was run.";
  if (by("evidence").length) {
    const pending = claims.filter((c) => c.status !== "supported").map((c) => c.claim);
    return {
      label: "PARTIAL EVIDENCE",
      reason:
        `Supporting evidence: ${supported.map((c) => c.claim).join(", ")}. ` +
        `Still unverified or untestable: ${pending.join(", ")}. ` +
        `FUNCTIONAL EVIDENCE FOUND requires a successful Live Test.${liveNote}`,
    };
  }
  if (by("blocked").length || liveTest) {
    const prevented = [...by("blocked").map((c) => `${c.name}: ${c.result}`), ...(liveTest ? [`Live Test: ${liveTest.summary}`] : [])];
    return {
      label: "INCONCLUSIVE",
      reason: `Reliable checking was prevented: ${prevented.join(" ")} No conclusion is drawn about the product.`,
    };
  }
  const ran = checks.filter((c) => c.status !== "not_applicable");
  return {
    label: "UNVERIFIED",
    reason: ran.length
      ? `The checks ran but found no observable product evidence: ${ran.map((c) => c.result).join(" ")}`
      : "No website, repository or program was supplied or published for this project, so there was nothing to verify.",
  };
}
