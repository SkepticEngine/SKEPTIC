/** Proof of Utility v1 report types. Shared by the engine, the API route, the CLI and storage. */
import type { LiveTestResult } from "./livetest/types";

export type { LiveTestResult } from "./livetest/types";

export type Evidence = { label: string; url: string };

/** The five classifications from the spec (Part 2), verbatim. */
export type Classification =
  | "FUNCTIONAL EVIDENCE FOUND"
  | "PARTIAL EVIDENCE"
  | "UNVERIFIED"
  | "CONTRADICTORY EVIDENCE"
  | "INCONCLUSIVE";

/**
 * Outcome of one check:
 * - evidence:       ran, and found observable supporting evidence
 * - no_evidence:    ran reliably, found nothing that supports a product claim
 * - contradiction:  ran, and the observation conflicts with a specific claim
 * - blocked:        could not run reliably (timeout, bot wall, rate limit, server error)
 * - not_applicable: nothing to check (no URL / repo / program supplied or found)
 */
export type CheckStatus = "evidence" | "no_evidence" | "contradiction" | "blocked" | "not_applicable";

export type CheckId = "website" | "github" | "onchain";

export type CheckResult = {
  id: CheckId;
  /** Spec letter: A website, C GitHub, D on-chain. B (Live Test) is a separate component. */
  letter: "A" | "C" | "D";
  name: string;
  status: CheckStatus;
  /** One-line human result. */
  result: string;
  /** Individual observations, each with its own evidence. */
  observations: Observation[];
  checkedAt: string;
  durationMs: number;
  evidence: Evidence[];
  limitations: string[];
};

export type Observation = {
  label: string;
  /** "supports" counts toward evidence; "conflicts" toward contradiction; "neutral" is context only. */
  weight: "supports" | "neutral" | "conflicts" | "blocked";
  detail: string;
  evidence: Evidence[];
};

/** A claim the project makes (explicitly, or implicitly by publishing a link), and what the checks say. */
export type Claim = {
  id: string;
  claim: string;
  /** Where the claim came from: user input, DexScreener profile, token metadata, project website. */
  source: string;
  /** partial: related evidence (the product exists) but the claimed function itself was not exercised. */
  status: "supported" | "partial" | "unverified" | "contradicted" | "untestable";
  basis: string;
};

export type UtilityInput = {
  mint?: string;
  url?: string;
  github?: string;
  programId?: string;
};

export type DiscoveredSources = {
  token: { mint: string; name: string | null; symbol: string | null } | null;
  websites: { url: string; source: string }[];
  github: { url: string; source: string }[];
  programs: { id: string; source: string }[];
  socials: { type: string; url: string; source: string }[];
  notes: string[];
};

export type UtilityReport = {
  id: string;
  version: "pou-v1";
  createdAt: string;
  input: UtilityInput;
  sources: DiscoveredSources;
  checks: CheckResult[];
  claims: Claim[];
  classification: {
    label: Classification;
    /** Why this label, in plain language, citing the rule applied. */
    reason: string;
  };
  limitations: string[];
  durationMs: number;
  /** Live Test (check B). Present only when a Live Test was requested for this report. */
  liveTest?: LiveTestResult;
};
