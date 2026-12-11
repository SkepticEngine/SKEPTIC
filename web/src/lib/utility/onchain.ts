/**
 * Check D — On-chain evidence for Solana programs (existing RPC client).
 *
 * For each program id (user input, project website, token metadata, or a linked
 * repo's Anchor.toml): is it a deployed executable program, and does it show
 * recent successful transactions from more than one wallet?
 *
 * Activity counts as evidence for the project only when the program is linked to
 * it by a published source (website, docs, metadata, the project's repository).
 * A program id typed by the user is checked and shown, but not counted, because
 * nothing establishes the connection.
 */
import { isSolanaAddress } from "../investigate";
import { link, short } from "../investigate/links";
import { describeError, rpc } from "../investigate/rpc";
import type { CheckResult, Claim, DiscoveredSources, Observation } from "./types";

const DAY = 86_400_000;
const RECENT_DAYS = 7;
const SIG_LIMIT = 100;
const SAMPLE_TX = 5;
const MAX_PROGRAMS = 3;

const UPGRADEABLE_LOADER = "BPFLoaderUpgradeab1e11111111111111111111111";

/** Shared protocol programs: their activity belongs to every user of the protocol, not to one project. */
const SHARED_PROGRAMS: Record<string, string> = {
  "11111111111111111111111111111111": "System Program",
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: "SPL Token",
  TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: "Token-2022",
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: "Associated Token Account",
  metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s: "Metaplex Token Metadata",
  MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: "Memo",
  ComputeBudget111111111111111111111111111111: "Compute Budget",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": "pump.fun",
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium AMM v4",
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: "Raydium CPMM",
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium CLMM",
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: "Meteora DLMM",
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: "Jupiter v6",
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca Whirlpools",
};

type AccountInfo = { executable: boolean; owner: string; lamports: number } | null;
type SigInfo = { signature: string; blockTime: number | null; err: unknown | null };
type Tx = { transaction: { message: { accountKeys: ({ pubkey: string; signer: boolean } | string)[] } } } | null;

/** 0: explicit claim; 1: Anchor.toml non-mainnet id; 2: address found near "program" in website text. */
const rank = (s: string) => (s.startsWith("project website text") ? 2 : s.startsWith("Anchor.toml") && !s.includes("programs.mainnet") ? 1 : 0);

/** A link source that establishes a published connection between the program and the project. */
const linkedBySource = (source: string) => source !== "user input";

export async function checkOnchain(sources: DiscoveredSources): Promise<{ check: CheckResult; claims: Claim[] }> {
  const started = Date.now();
  const checkedAt = new Date().toISOString();
  const observations: Observation[] = [];
  const claims: Claim[] = [];
  const limitations = [
    `Activity is sampled from the latest ${SIG_LIMIT} transactions; ${SAMPLE_TX} are opened to count distinct signers.`,
    "Transaction counts show the program is used, not what users do with it or that a specific product feature works.",
    "A program is linked to the project only through the project's own website, metadata or repository.",
    "An Anchor.toml localnet/devnet id that is also executable on mainnet is treated as the project's program (same keypair address).",
  ];

  // Programs written loosely on a website are only candidates: keep valid addresses, and
  // check up to MAX_PROGRAMS, explicitly supplied/declared ones first.
  const ordered = [...sources.programs]
    .filter((p) => isSolanaAddress(p.id))
    .sort((a, b) => rank(a.source) - rank(b.source));
  const invalid = sources.programs.filter((p) => !isSolanaAddress(p.id) && p.source === "user input");
  for (const p of invalid) {
    observations.push({ label: `"${p.id}" is not a Solana address`, weight: "neutral", detail: "The supplied program id is not a valid base58 public key.", evidence: [] });
  }
  const targets = ordered.slice(0, MAX_PROGRAMS);

  if (!targets.length) {
    return {
      check: {
        id: "onchain",
        letter: "D",
        name: "On-chain evidence",
        status: "not_applicable",
        result: invalid.length ? "The supplied program id is not a valid Solana address." : "No Solana program id was supplied or published by the project.",
        observations,
        checkedAt,
        durationMs: Date.now() - started,
        evidence: [],
        limitations,
      },
      claims,
    };
  }

  let skippedCandidates = 0;
  for (const p of targets) {
    // Only an explicit claim (user input, metadata, Anchor mainnet section) can be contradicted by a missing program.
    const candidateOnly = rank(p.source) > 0;
    const shared = SHARED_PROGRAMS[p.id];
    const acc = link.account(p.id, `Program ${short(p.id)}`);
    try {
      const info = (await rpc<{ value: AccountInfo }>("getAccountInfo", [p.id, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }])).value;

      if (!info?.executable) {
        if (candidateOnly) {
          skippedCandidates++; // an address on the page that is not a program (wallet, token, ...): not a claim
          continue;
        }
        observations.push({
          label: `${short(p.id)} is not a deployed program`,
          weight: "conflicts",
          detail: info ? `The account exists but is not executable (owner ${short(info.owner)}).` : "No account exists at this address on Solana mainnet.",
          evidence: [acc],
        });
        claims.push({ id: `program:${p.id}`, claim: `Solana program ${short(p.id)}`, source: p.source, status: "contradicted", basis: info ? "Account is not executable." : "No account on mainnet." });
        continue;
      }

      const sigs = await rpc<SigInfo[]>("getSignaturesForAddress", [p.id, { limit: SIG_LIMIT }]);
      const ok = sigs.filter((s) => !s.err);
      const newest = sigs[0]?.blockTime ? sigs[0].blockTime * 1000 : null;
      const oldest = sigs.at(-1)?.blockTime ? sigs.at(-1)!.blockTime! * 1000 : null;
      const recentOk = ok.filter((s) => s.blockTime && Date.now() - s.blockTime * 1000 <= RECENT_DAYS * DAY);

      const signers = new Set<string>();
      let sampled = 0;
      for (const s of ok.slice(0, SAMPLE_TX)) {
        try {
          const tx = await rpc<Tx>("getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 }]);
          const first = tx?.transaction.message.accountKeys[0];
          if (!first) continue;
          sampled++;
          signers.add(typeof first === "string" ? first : first.pubkey);
        } catch {
          // sampling is best effort
        }
      }

      const span =
        newest && oldest
          ? `Latest ${sigs.length} transactions span ${new Date(oldest).toISOString().slice(0, 16).replace("T", " ")} → ${new Date(newest).toISOString().slice(0, 16).replace("T", " ")} UTC`
          : "No transactions recorded";
      const detail =
        `${span}; ${ok.length} succeeded, ${sigs.length - ok.length} failed. ` +
        (sampled
          ? `${signers.size} distinct fee payer${signers.size === 1 ? "" : "s"} in a sample of ${sampled}. `
          : ok.length
            ? "Fee payers could not be read. "
            : "") +
        `${info.owner === UPGRADEABLE_LOADER ? "Upgradeable program." : `Owner loader ${short(info.owner)}.`} ` +
        `Program id source: ${p.source}.`;
      const evidence = [acc, ...ok.slice(0, 2).map((s, i) => link.tx(s.signature, `Recent transaction ${i + 1}`))];
      // Signatures alone prove activity; a failed fee payer sample must not read as "no transactions".
      const active = recentOk.length > 0;
      const linked = linkedBySource(p.source) && !shared;

      let weight: Observation["weight"] = "neutral";
      let label: string;
      if (shared) {
        label = `${short(p.id)} is ${shared}, a shared protocol program`;
      } else if (!active) {
        label = `Program ${short(p.id)} has no successful transactions in the last ${RECENT_DAYS} days`;
      } else if (!linked) {
        label = `Program ${short(p.id)} is active, but not linked to the project by a published source`;
      } else {
        label = `Program ${short(p.id)} is active on mainnet`;
        weight = "supports";
      }
      observations.push({
        label,
        weight,
        detail: shared ? `${detail} Its activity reflects every user of ${shared}, not this project.` : detail,
        evidence,
      });
      claims.push({
        id: `program:${p.id}`,
        claim: `Solana program ${short(p.id)} in use`,
        source: p.source,
        status: weight === "supports" ? "supported" : "unverified",
        basis:
          weight === "supports"
            ? `${recentOk.length} successful transactions in ${RECENT_DAYS} days among the latest ${SIG_LIMIT}.`
            : shared
              ? "Shared protocol program; not project-specific."
              : !active
                ? "No recent successful activity."
                : "Active, but the connection to the project is only user-asserted.",
      });
    } catch (e) {
      observations.push({ label: `Program ${short(p.id)} could not be checked`, weight: "blocked", detail: describeError(e), evidence: [acc] });
      claims.push({ id: `program:${p.id}`, claim: `Solana program ${short(p.id)}`, source: p.source, status: "untestable", basis: describeError(e) });
    }
  }
  if (skippedCandidates) {
    limitations.push(`${skippedCandidates} address(es) found near the word "program" on the website are not executable programs and were ignored.`);
  }

  const has = (w: Observation["weight"]) => observations.some((o) => o.weight === w);
  const status: CheckResult["status"] = has("conflicts")
    ? "contradiction"
    : has("supports")
      ? "evidence"
      : has("blocked")
        ? "blocked"
        : observations.length
          ? "no_evidence"
          : "not_applicable";
  const result =
    status === "not_applicable"
      ? "Addresses on the website were checked; none is a deployed program."
      : observations.map((o) => o.label).join("; ") + ".";

  return {
    check: { id: "onchain", letter: "D", name: "On-chain evidence", status, result, observations, checkedAt, durationMs: Date.now() - started, evidence: observations.flatMap((o) => o.evidence), limitations },
    claims,
  };
}
