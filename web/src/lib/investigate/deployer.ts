/**
 * Basic deployer information: who paid for the mint's first transaction, and when.
 * With a Helius RPC the mint's history is read oldest-first (getTransactionsForAddress),
 * so the creation is found however long the history is. Otherwise the signature history
 * is walked backwards up to MAX_PAGES pages, and very busy tokens are reported as
 * "not traced" instead of guessed.
 */
import { rpc, rpcUrl } from "./rpc";
import type { DeployerData } from "./types";

const PAGE = 1000;
const MAX_PAGES = 5;

type Sig = { signature: string; blockTime: number | null; err: unknown };

type ParsedIx = { parsed?: { type?: string; info?: { mint?: string } } };
type ParsedTx = {
  blockTime: number | null;
  transaction: { message: { accountKeys: { pubkey: string; signer: boolean }[]; instructions: ParsedIx[] } };
  meta: { innerInstructions?: { instructions: ParsedIx[] }[] } | null;
};

/** How many of the earliest transactions are checked for the mint's creation. */
const SCAN_FIRST = 8;

function createsMint(tx: ParsedTx, mint: string): boolean {
  const allIx = [
    ...tx.transaction.message.instructions,
    ...(tx.meta?.innerInstructions ?? []).flatMap((i) => i.instructions),
  ];
  return allIx.some(
    (ix) =>
      (ix.parsed?.type === "initializeMint" || ix.parsed?.type === "initializeMint2") &&
      ix.parsed.info?.mint === mint,
  );
}

export class HistoryTooLongError extends Error {
  constructor(pages = MAX_PAGES) {
    super(
      `This token has more than ${(PAGE * pages).toLocaleString("en-US")} transactions. ` +
        "Investigate v1 does not trace history this deep, so the creator is not identified.",
    );
    this.name = "HistoryTooLongError";
  }
}

/** pump.fun tokens record their creator in the bonding curve: no history walk needed. */
export async function deployerFromCurve(
  mint: string,
  curve: { address: string; creator: string },
  launchedAt: string | null,
  creationSignature: string | null = null,
): Promise<DeployerData> {
  const balance = await rpc<{ value: number }>("getBalance", [curve.creator]).catch(() => null);
  const ageHours = launchedAt ? Math.max(0, (Date.now() - Date.parse(launchedAt)) / 3_600_000) : null;
  return {
    mint,
    address: curve.creator,
    source: "pump.fun-curve",
    creationSignature,
    signers: [],
    curveAddress: curve.address,
    createdAt: launchedAt,
    ageHours: ageHours === null ? null : Math.round(ageHours * 10) / 10,
    confirmedMintCreation: true,
    solBalance: balance ? Math.round((balance.value / 1e9) * 1000) / 1000 : null,
  };
}

/**
 * Helius only: the mint's earliest transactions, oldest first, in one request.
 * Returns null when the provider does not support it (the history walk is used then).
 */
async function earliestViaHelius(mint: string): Promise<{ sig: Sig; tx: ParsedTx }[] | null> {
  if (!/helius-rpc.com/i.test(rpcUrl())) return null;
  try {
    const res = await rpc<{ data: (ParsedTx & { transaction: { signatures: string[] }; meta: { err: unknown } | null })[] }>(
      "getTransactionsForAddress",
      [mint, { transactionDetails: "full", encoding: "jsonParsed", maxSupportedTransactionVersion: 1, sortOrder: "asc", limit: SCAN_FIRST }],
    );
    return res.data.map((tx) => ({
      sig: { signature: tx.transaction.signatures[0], blockTime: tx.blockTime, err: tx.meta?.err ?? null },
      tx,
    }));
  } catch {
    return null;
  }
}

const FIRST_CACHE_MAX = 5000;
/** A mint's first transaction never changes: kept for this server's lifetime. */
const firsts = new Map<string, string>();

/**
 * When the mint's account first appears on chain: the time of its earliest transaction,
 * which for practically every token is its creation. Helius only, one light request
 * (signatures, not full transactions), cached. Null when it cannot be read.
 */
export async function firstActivityAt(mint: string): Promise<string | null> {
  const hit = firsts.get(mint);
  if (hit) return hit;
  if (!/helius-rpc.com/i.test(rpcUrl())) return null;
  try {
    const res = await rpc<{ data: { blockTime?: number | null }[] }>("getTransactionsForAddress", [
      mint,
      { transactionDetails: "signatures", sortOrder: "asc", limit: 1 },
    ]);
    const time = res.data[0]?.blockTime;
    if (!time) return null;
    const at = new Date(time * 1000).toISOString();
    if (firsts.size >= FIRST_CACHE_MAX) firsts.delete(firsts.keys().next().value as string);
    firsts.set(mint, at);
    return at;
  } catch {
    return null;
  }
}

export type Creation = { signature: string; at: string };

const CREATION_CACHE_MAX = 1000;
/** A mint's creation never changes, so one found read is kept for this server's lifetime. */
const creations = new Map<string, Creation>();

/**
 * The mint's creation transaction and its time (Helius only: one request, cached).
 * Null when the provider cannot read oldest-first or the creation is not among the
 * earliest transactions; that is not cached, so a later request tries again.
 */
export async function findCreation(mint: string): Promise<Creation | null> {
  const hit = creations.get(mint);
  if (hit) return hit;
  const early = await earliestViaHelius(mint);
  const created = early?.find((e) => e.sig.err === null && createsMint(e.tx, mint));
  const time = created?.sig.blockTime;
  if (!created || !time) return null;
  const found = { signature: created.sig.signature, at: new Date(time * 1000).toISOString() };
  if (creations.size >= CREATION_CACHE_MAX) creations.delete(creations.keys().next().value as string);
  creations.set(mint, found);
  return found;
}

async function result(mint: string, picked: { sig: Sig; tx: ParsedTx }, confirmedMintCreation: boolean): Promise<DeployerData> {
  const { sig, tx } = picked;
  const feePayer = tx.transaction.message.accountKeys[0]?.pubkey;
  if (!feePayer) throw new Error("Could not read the creation transaction's fee payer.");
  const signers = tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey);
  const blockTime = tx.blockTime ?? sig.blockTime;
  const createdAt = blockTime ? new Date(blockTime * 1000).toISOString() : null;
  const ageHours = blockTime ? Math.max(0, (Date.now() / 1000 - blockTime) / 3600) : null;
  const balance = await rpc<{ value: number }>("getBalance", [feePayer]).catch(() => null);
  return {
    mint,
    address: feePayer,
    source: "first-transaction",
    creationSignature: sig.signature,
    signers,
    curveAddress: null,
    createdAt,
    ageHours: ageHours === null ? null : Math.round(ageHours * 10) / 10,
    confirmedMintCreation,
    solBalance: balance ? Math.round((balance.value / 1e9) * 1000) / 1000 : null,
  };
}

export async function fetchDeployer(mint: string, maxPages = MAX_PAGES): Promise<DeployerData> {
  // Oldest-first read: works for any history length.
  const early = await earliestViaHelius(mint);
  if (early && early.length) {
    const ok = early.filter((e) => e.sig.err === null);
    const created = ok.find((e) => createsMint(e.tx, mint));
    if (created) return result(mint, created, true);
  }

  let before: string | undefined;
  let oldest: Sig | null = null;
  let lastPage: Sig[] = [];
  let reachedStart = false;

  for (let page = 0; page < maxPages; page++) {
    const sigs = await rpc<Sig[]>("getSignaturesForAddress", [
      mint,
      { limit: PAGE, ...(before ? { before } : {}) },
    ]);
    if (sigs.length === 0) {
      reachedStart = true;
      break;
    }
    // Keep the tail of the previous page too, in case the last page is very short.
    lastPage = [...lastPage.slice(-SCAN_FIRST), ...sigs];
    oldest = sigs[sigs.length - 1];
    if (sigs.length < PAGE) {
      reachedStart = true;
      break;
    }
    before = oldest.signature;
  }

  if (!reachedStart) throw new HistoryTooLongError(maxPages);
  if (!oldest) throw new Error("No transactions found for this mint.");

  // Other transactions can reference a mint address before it exists (launchpad configs,
  // vanity pre-allocation), so the oldest signature is not always the creation. Scan the
  // earliest few, oldest first, for the one that runs initializeMint for this mint.
  const candidates = lastPage.filter((s) => s.err === null).slice(-SCAN_FIRST).reverse();
  if (candidates.length === 0) candidates.push(oldest);

  let chosen: { sig: Sig; tx: ParsedTx } | null = null;
  let first: { sig: Sig; tx: ParsedTx } | null = null;
  for (const sig of candidates) {
    const tx = await rpc<ParsedTx | null>("getTransaction", [
      sig.signature,
      { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 },
    ]);
    if (!tx) continue;
    first ??= { sig, tx };
    if (createsMint(tx, mint)) {
      chosen = { sig, tx };
      break;
    }
  }
  const confirmedMintCreation = chosen !== null;
  const picked = chosen ?? first;
  if (!picked) throw new Error("The mint's first transactions are no longer available from this RPC.");
  return result(mint, picked, confirmedMintCreation);
}
