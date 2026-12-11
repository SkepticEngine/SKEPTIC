/** Live Test (Proof of Utility check B) result types. */
import type { Evidence } from "../types";

/** Supported scenarios. v1 has one: a public AI chat application (the spec's own example). */
export type LiveTestScenario = "ai-chat";

/**
 * - passed:       the supported feature was found, the safe interaction was performed
 *                 and the expected response appeared. Verifies only that observed behaviour.
 * - inconclusive: the test could not be completed reliably (feature not found, login or
 *                 wallet required, bot protection, timeout, unreachable, blocked by the
 *                 sandbox). Says nothing about whether the product works, and is never
 *                 a finding of fraud.
 */
export type LiveTestOutcome = "passed" | "inconclusive";

export type LiveTestReason =
  | "response_received"
  | "invalid_url"
  | "blocked_target"
  | "unreachable"
  | "http_error"
  | "bot_wall"
  | "offsite_redirect"
  | "feature_not_found"
  | "login_required"
  | "wallet_required"
  | "submit_failed"
  | "no_response"
  | "error_response"
  /** New text appeared but did not answer the test question. */
  | "unconfirmed_response"
  /** The site wants its terms, privacy or cookie rules accepted first. */
  | "consent_required"
  | "request_limit"
  | "timeout"
  | "busy"
  | "browser_unavailable"
  | "internal_error";

export type LiveTestResult = {
  id: string;
  version: "livetest-v1";
  scenario: LiveTestScenario;
  /** URL the test was asked to open. */
  testedUrl: string;
  /** URL the page ended on (after redirects), when it loaded. */
  finalUrl: string | null;
  /** Plain-language name of the feature that was exercised. */
  testedFeature: string;
  executedAt: string;
  durationMs: number;
  result: LiveTestOutcome;
  reason: LiveTestReason;
  /** One-line human result. */
  summary: string;
  interaction: {
    prompt: string;
    /** How the chat input was identified (selector + hints), when found. */
    input: string | null;
    /** How the prompt was submitted (Enter key / send button). */
    submittedWith: string | null;
    /** Text that appeared after submission (truncated), when any. */
    response: string | null;
    /** The response answers the test question (older reports: contains the word it asked for). */
    responseReferencesPrompt: boolean | null;
    /** Seconds from submission until the response stopped changing. */
    responseSeconds: number | null;
  };
  /** Evidence-store keys (`artifacts/<name>`), git-ignored. */
  artifacts: { screenshot: string | null; screenshotBefore: string | null; log: string | null };
  /** Timestamped execution log. */
  log: string[];
  network: { requests: number; blocked: { url: string; why: string }[]; limitReached: boolean };
  evidence: Evidence[];
  /** Test conditions and what the result does not show. */
  limitations: string[];
  /** Verification conclusion in plain language. */
  conclusion: string;
};
