/** Largest token accounts and who owns them. */
import { PublicKey } from "@solana/web3.js";
import { rpc } from "./rpc";
import type { Holder, HoldersData, MintData } from "./types";

/** Well-known owners worth naming. Anything else off-curve is labelled generically. */
const KNOWN_OWNERS: Record<string, string> = {
  "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1": "Raydium AMM pool",
  GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL: "Raydium CPMM pool",
  "1nc1nerator11111111111111111111111111111111": "Burn address",
};

type LargestResult = { value: { address: string; amount: string }[] };
type MultipleResult = {
  value: (null | { data: { parsed?: { info?: { owner?: string } } } | [string, string] })[];
};

function isProgramControlled(owner: string): boolean {
  try {
    return !PublicKey.isOnCurve(new PublicKey(owner).toBytes());
  } catch {
    return false;
  }
}

/** Percentage of supply with BigInt precision, rounded to the nearest 2 decimals. */
function pct(amountRaw: bigint, supplyRaw: bigint): number {
  if (supplyRaw === BigInt(0)) return 0;
  return Number((amountRaw * BigInt(10_000) + supplyRaw / BigInt(2)) / supplyRaw) / 100;
}

export async function fetchHolders(mint: string, mintData: MintData): Promise<HoldersData> {
  const largest = await rpc<LargestResult>("getTokenLargestAccounts", [mint, { commitment: "confirmed" }]).catch((e) => {
    // Tokens with millions of holder accounts: the RPC refuses to rank them. Say that plainly.
    if (e instanceof Error && /too many accounts/i.test(e.message))
      throw new Error("This token has too many holder accounts for the Solana RPC to rank them, so holder concentration is not available.");
    throw e;
  });
  const accounts = largest.value;
  const supplyRaw = BigInt(mintData.supplyRaw);

  const owners = accounts.length
    ? await rpc<MultipleResult>("getMultipleAccounts", [
        accounts.map((a) => a.address),
        { encoding: "jsonParsed" },
      ])
    : { value: [] };

  const holders: Holder[] = accounts.map((a, i) => {
    const acc = owners.value[i];
    const owner = acc && !Array.isArray(acc.data) ? acc.data.parsed?.info?.owner ?? null : null;
    const programControlled = owner ? isProgramControlled(owner) : false;
    const known = owner ? KNOWN_OWNERS[owner] : undefined;
    return {
      tokenAccount: a.address,
      owner,
      amount: Number(BigInt(a.amount)) / 10 ** mintData.decimals,
      pctOfSupply: pct(BigInt(a.amount), supplyRaw),
      programControlled: programControlled || known !== undefined,
      label: known ?? (programControlled ? "Program-controlled (pool, vault, lock or curve)" : null),
    };
  });

  const wallets = holders.filter((h) => !h.programControlled);
  // Add the raw amounts, not the rounded percentages, so rounding errors do not pile up.
  const share = (picked: LargestResult["value"]) => pct(picked.reduce((a, x) => a + BigInt(x.amount), BigInt(0)), supplyRaw);
  return {
    sampled: holders.length,
    holders,
    top10Pct: share(accounts.slice(0, 10)),
    top10WalletsPct: share(accounts.filter((_, i) => !holders[i].programControlled).slice(0, 10)),
    largestWallet: wallets[0] ?? null,
  };
}
