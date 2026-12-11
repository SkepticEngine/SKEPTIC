/** Validate and normalise Proof of Utility input (API body or CLI flags). */
import { isSolanaAddress } from "../investigate";
import { normalizeUrl } from "./http";
import { isGithubUrl } from "./sources";
import type { UtilityInput } from "./types";

export class InputError extends Error {}

export function parseInput(raw: Record<string, unknown>): UtilityInput {
  const str = (k: string) => {
    const v = raw[k];
    if (v === undefined || v === null || v === "") return undefined;
    if (typeof v !== "string" || v.length > 500) throw new InputError(`"${k}" must be a string of at most 500 characters.`);
    return v.trim() || undefined;
  };
  const input: UtilityInput = {};
  const mint = str("mint");
  const url = str("url");
  const github = str("github");
  const programId = str("programId");

  if (mint) {
    if (!isSolanaAddress(mint)) throw new InputError("mint is not a valid Solana address.");
    input.mint = mint;
  }
  if (url) {
    const u = normalizeUrl(url);
    if (!u) throw new InputError("url is not a valid http(s) URL.");
    if (isGithubUrl(u)) input.github = u;
    else input.url = u;
  }
  if (github) {
    const u = normalizeUrl(github);
    if (!u || !isGithubUrl(u)) throw new InputError("github must be a github.com URL.");
    input.github = u;
  }
  if (programId) {
    if (!isSolanaAddress(programId)) throw new InputError("programId is not a valid Solana address.");
    input.programId = programId;
  }
  if (!input.mint && !input.url && !input.github && !input.programId) {
    throw new InputError("Provide at least one of: mint, url, github, programId.");
  }
  return input;
}

/**
 * Live Test option (API body / CLI): `liveTest: true` tests the detected app page,
 * `liveTest: "<url>"` (or `liveTestUrl`) tests that URL. Absent or false: no Live Test.
 */
export function parseLiveTestOption(raw: Record<string, unknown>): boolean | string | undefined {
  const v = raw.liveTestUrl ?? raw.liveTest;
  if (v === undefined || v === null || v === false || v === "" || v === "false" || v === "0") return undefined;
  if (v === true || v === "true" || v === "1") return true;
  if (typeof v !== "string" || v.length > 500) throw new InputError("liveTest must be true or an http(s) URL.");
  const u = normalizeUrl(v);
  if (!u) throw new InputError("liveTest URL is not a valid http(s) URL.");
  return u;
}
