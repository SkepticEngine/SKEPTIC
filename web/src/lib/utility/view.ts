/**
 * The six Proof of Utility checks as SKEPTIC shows them, derived from a stored report:
 *
 *   1 Website Check        homepage reachable, down or parked            (check A, homepage)
 *   2 Product Detection    app, demo or docs pages linked and reachable  (check A, product links)
 *   3 GitHub Intelligence  public repositories and development activity  (check C)
 *   4 Claim Verification   project claims compared with the evidence     (claims-match)
 *   5 Usage Evidence       public on-chain usage, plus a Live Test       (check D, check B)
 *   6 Utility Verdict      classification, headline and confidence
 *
 * Pure and deterministic, so reports stored before this view existed render the same way.
 */
import { isPerformanceClaim, matchClaims } from "./claims-match";
import type { CheckResult, Claim, Observation, UtilityReport } from "./types";

export type Tone = "ok" | "warn" | "bad" | "none";
export type Tile = { label: string; value: string; tone: Tone; detail: string };
export type Confidence = { level: "High" | "Medium" | "Low"; reason: string };

export type UtilityView = {
  claim: { text: string; status: string; tone: Tone; basis: string; source: string } | null;
  tiles: { website: Tile; product: Tile; github: Tile; usage: Tile };
  claims: Claim[];
  checks: { website: CheckResult | null; product: CheckResult | null; github: CheckResult | null; usage: CheckResult | null };
  verdict: { headline: string; explanation: string; confidence: Confidence };
};

const PRODUCT_OBS = /^(Application|Documentation|Public demo) (page reachable|link\b)|^Documentation link has little content$/;

export const CLAIM_LABEL: Record<Claim["status"], { label: string; tone: Tone }> = {
  supported: { label: "Supported", tone: "ok" },
  partial: { label: "Partially verified", tone: "warn" },
  unverified: { label: "Unverified", tone: "warn" },
  untestable: { label: "Unverified", tone: "warn" },
  contradicted: { label: "Contradicted", tone: "bad" },
};

function statusOf(obs: Observation[], fallback: CheckResult["status"]): CheckResult["status"] {
  const has = (w: Observation["weight"]) => obs.some((o) => o.weight === w);
  if (has("conflicts")) return "contradiction";
  if (has("supports")) return "evidence";
  if (has("blocked")) return "blocked";
  return obs.length ? "no_evidence" : fallback;
}

/** Splits check A into the Website Check (homepage) and Product Detection (product links). */
function splitWebsite(a: CheckResult | undefined): { website: CheckResult | null; product: CheckResult | null } {
  if (!a) return { website: null, product: null };
  const productObs = a.observations.filter((o) => PRODUCT_OBS.test(o.label));
  const siteObs = a.observations.filter((o) => !PRODUCT_OBS.test(o.label));
  const homeRead = siteObs.some((o) => /^Website .+ reachable$/.test(o.label));

  let siteStatus = statusOf(siteObs, a.status);
  if (siteStatus === "no_evidence" && homeRead) siteStatus = "evidence";
  const productStatus: CheckResult["status"] =
    a.status === "not_applicable" ? "not_applicable" : !homeRead && !productObs.length ? "not_applicable" : statusOf(productObs, "no_evidence");

  const reachable = productObs.filter((o) => o.weight === "supports").map((o) => o.label.replace(" page reachable", "").toLowerCase());
  return {
    website: {
      ...a,
      name: "Website Check",
      status: siteStatus,
      result:
        siteStatus === "not_applicable"
          ? "No project website was supplied or listed."
          : siteStatus === "contradiction"
            ? siteObs.filter((o) => o.weight === "conflicts").map((o) => o.label).join("; ") + "."
            : homeRead
              ? siteObs.filter((o) => /^Website .+ reachable$/.test(o.label)).map((o) => o.label).join("; ") + "."
              : "The website could not be read reliably.",
      observations: siteObs,
      evidence: siteObs.flatMap((o) => o.evidence),
      limitations: a.limitations.slice(0, 1),
    },
    product: {
      ...a,
      name: "Product Detection",
      status: productStatus,
      result:
        productStatus === "not_applicable"
          ? "Nothing to look for: no readable project website."
          : reachable.length
            ? `Reachable product pages: ${[...new Set(reachable)].join(", ")}.`
            : productObs.length
              ? productObs.map((o) => o.label).join("; ") + "."
              : "The website links to no application, demo or documentation page.",
      observations: productObs,
      evidence: productObs.flatMap((o) => o.evidence),
      limitations: a.limitations.slice(1),
    },
  };
}

function websiteTile(c: CheckResult | null): Tile {
  const label = "Website";
  if (!c || c.status === "not_applicable") return { label, value: "None listed", tone: "none", detail: "No website published" };
  if (c.status === "contradiction") return { label, value: "Parked", tone: "bad", detail: "Domain parked or for sale" };
  if (c.status === "evidence") return { label, value: "Live", tone: "ok", detail: "Homepage reachable" };
  return { label, value: "Unreachable", tone: "warn", detail: "Down, blocked or timed out" };
}

function productTile(c: CheckResult | null): Tile {
  const label = "App / Demo";
  if (!c || c.status === "not_applicable") return { label, value: "Not checked", tone: "none", detail: "No readable website" };
  const ok = c.observations.filter((o) => o.weight === "supports");
  if (ok.some((o) => !o.label.startsWith("Documentation"))) return { label, value: "Detected", tone: "ok", detail: "App or demo page reachable" };
  if (c.status === "contradiction") return { label, value: "Broken link", tone: "bad", detail: "Linked product page not found" };
  if (ok.length) return { label, value: "Docs only", tone: "warn", detail: "Documentation, no app or demo" };
  if (c.status === "blocked") return { label, value: "Blocked", tone: "warn", detail: "Product link could not be read" };
  return { label, value: "Not found", tone: "warn", detail: "No app or demo linked" };
}

function githubTile(c: CheckResult | null): Tile {
  const label = "GitHub Activity";
  if (!c || c.status === "not_applicable") return { label, value: "None linked", tone: "none", detail: "No repository published" };
  if (c.status === "evidence") return { label, value: "Found", tone: "ok", detail: "Public code with recent activity" };
  if (c.status === "contradiction") return { label, value: "Not found", tone: "bad", detail: "Linked repository missing" };
  if (c.status === "blocked") return { label, value: "Blocked", tone: "warn", detail: "GitHub could not be read" };
  return { label, value: "Inactive", tone: "warn", detail: "No recent public development" };
}

function usageTile(c: CheckResult | null, report: UtilityReport): Tile {
  const label = "Real Usage";
  if (report.liveTest?.result === "passed") return { label, value: "Tested", tone: "ok", detail: "Live Test passed" };
  if (!c || c.status === "not_applicable") return { label, value: "Unverified", tone: "warn", detail: "No public usage data to measure" };
  if (c.status === "evidence") return { label, value: "Found", tone: "ok", detail: "Project program in use on-chain" };
  if (c.status === "contradiction") return { label, value: "Conflict", tone: "bad", detail: "Claimed program not deployed" };
  if (c.status === "blocked") return { label, value: "Blocked", tone: "warn", detail: "On-chain data unavailable" };
  return { label, value: "Unverified", tone: "warn", detail: "No recent project-linked activity" };
}

function confidence(checks: (CheckResult | null)[], contradiction: boolean): Confidence {
  const s = checks.map((c) => c?.status ?? "not_applicable");
  const checked = s.filter((x) => x === "evidence" || x === "no_evidence" || x === "contradiction").length;
  const blocked = s.filter((x) => x === "blocked").length;
  const nothing = s.length - checked - blocked;
  let level: Confidence["level"] = checked >= 3 && blocked === 0 ? "High" : checked >= 2 ? "Medium" : "Low";
  if (contradiction && level === "Low") level = "Medium";
  const parts = [`${checked} of ${s.length} evidence sources could be checked`];
  if (blocked) parts.push(`${blocked} blocked`);
  if (nothing) parts.push(`${nothing} had nothing published to check`);
  return { level, reason: `${parts.join(", ")}. Confidence says how much evidence was available, not how good the project is.` };
}

/** Report claims, matched to the evidence (reports stored before Claim Verification are matched here). */
function matchedClaims(report: UtilityReport): Claim[] {
  const claims = report.claims.map((c) => ({ ...c }));
  const unmatched = claims.some((c) => c.id.startsWith("feature:") && /Whether it works needs a Live Test/.test(c.basis));
  if (unmatched) matchClaims(claims, report.checks, report.liveTest);
  return claims;
}

export function utilityView(report: UtilityReport): UtilityView {
  const { website, product } = splitWebsite(report.checks.find((c) => c.id === "website"));
  const github = report.checks.find((c) => c.id === "github") ?? null;
  const usage = report.checks.find((c) => c.id === "onchain") ?? null;
  const tiles = { website: websiteTile(website), product: productTile(product), github: githubTile(github), usage: usageTile(usage, report) };
  const claims = matchedClaims(report);

  const primary = claims.find((c) => c.id.startsWith("feature:")) ?? null;
  const claim = primary
    ? { text: primary.claim, status: CLAIM_LABEL[primary.status].label, tone: CLAIM_LABEL[primary.status].tone, basis: primary.basis, source: primary.source }
    : null;

  const label = report.classification.label;
  const productFound = tiles.product.value === "Detected";
  const perf = primary ? isPerformanceClaim(primary.claim) : false;
  const page = product?.observations.some((o) => o.weight === "supports" && o.label.startsWith("Public demo")) ? "demonstration" : "application page";
  const what = primary ? primary.claim.charAt(0).toLowerCase() + primary.claim.slice(1) : "the product";
  const contradicted = claims.filter((c) => c.status === "contradicted");

  let headline: string;
  let explanation: string;
  switch (label) {
    case "CONTRADICTORY EVIDENCE":
      headline = "Claims conflict with the evidence.";
      explanation = contradicted.length
        ? `${contradicted[0].claim}: ${contradicted[0].basis.replace(/\.$/, "")}. This is a conflict with a claim, not a finding of fraud.`
        : "An observed result conflicts with a specific claim. This is not a finding of fraud.";
      break;
    case "FUNCTIONAL EVIDENCE FOUND":
      headline = "Product exists. Tested function works.";
      explanation = `${report.liveTest?.summary ?? "A Live Test passed."} Only the tested interaction is verified, not quality or every feature.`;
      break;
    case "PARTIAL EVIDENCE":
      headline = productFound
        ? `Product exists. ${perf ? "Performance" : "Function"} unverified.`
        : tiles.github.value === "Found"
          ? "Code exists. Product unverified."
          : tiles.usage.value === "Found"
            ? "Program in use. Product unverified."
            : "Some evidence. Product unverified.";
      explanation = productFound
        ? `A publicly accessible ${page} was detected, but independent evidence that ${what} ${perf ? "performs as claimed" : "works as claimed"} was not established.`
        : `Supporting evidence was found (${[tiles.github, tiles.usage].filter((t) => t.tone === "ok").map((t) => t.detail.toLowerCase()).join("; ") || "see the checks"}), but no usable product was detected and no function was tested.`;
      break;
    case "INCONCLUSIVE":
      headline = "Checks were blocked. No conclusion.";
      explanation = "Reliable checking was prevented by bot protection, timeouts or rate limits. This says nothing about whether the project is real.";
      break;
    default:
      headline = "No product evidence found.";
      explanation = [tiles.website, tiles.product, tiles.github, tiles.usage].every((t) => t.tone === "none" || t.value === "Unverified")
        ? "No website, repository or program was published for this project, so there was nothing to verify."
        : "The checks ran, but found no reachable product, active public code or project-linked on-chain usage.";
  }

  return {
    claim,
    tiles,
    claims,
    checks: { website, product, github, usage },
    verdict: {
      headline,
      explanation,
      confidence: confidence([website, product, github, usage], label === "CONTRADICTORY EVIDENCE"),
    },
  };
}
