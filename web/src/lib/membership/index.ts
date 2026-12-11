/**
 * Membership: the tier a wallet qualifies for from the SKPT it holds on-chain.
 * Holdings are read, never moved. Balances are cached for a few minutes; `refresh`
 * reads again.
 *
 * Configuration (until SKPT launches this is a temporary token):
 *   SKPT_MINT     the SKPT mint address (the "CA")
 *   SKPT_CLUSTER  mainnet (default) or devnet
 */
import { tierFor, nextTier, type Tier } from "../access/config";
import { call, parseCluster, type Cluster } from "../solana/cluster";

const CACHE_MS = 5 * 60_000;
const cache = new Map<string, { at: number; balance: SkptBalance }>();

export type SkptBalance = { amount: number; accounts: number; checkedAt: string };

export type Membership = {
  tier: Tier;
  next: Tier | null;
  /** null when the wallet could not be read (the free tier then applies). */
  balance: SkptBalance | null;
  skpt: { mint: string | null; cluster: Cluster; temporary: boolean };
  /** Why the balance is missing, when it is. */
  note: string | null;
};

export function skptConfig(): { mint: string | null; cluster: Cluster; temporary: boolean } {
  const mint = (process.env.SKPT_MINT ?? "").trim() || null;
  const cluster = parseCluster(process.env.SKPT_CLUSTER);
  // Mainnet SKPT is the real one once it launches; anything else is a stand-in.
  return { mint, cluster, temporary: cluster !== "mainnet" || process.env.SKPT_TEMPORARY === "1" };
}

type ParsedAccount = { account: { data: { parsed: { info: { tokenAmount: { uiAmountString: string } } } } } };

/** SKPT held by the wallet across all of its token accounts for the mint. */
export async function readSkptBalance(wallet: string, refresh = false): Promise<SkptBalance> {
  const { mint, cluster } = skptConfig();
  if (!mint) throw new Error("SKPT_MINT is not set.");
  const key = `${cluster}:${mint}:${wallet}`;
  const hit = cache.get(key);
  if (!refresh && hit && Date.now() - hit.at < CACHE_MS) return hit.balance;

  const res = await call<{ value: ParsedAccount[] }>(cluster, "getTokenAccountsByOwner", [
    wallet,
    { mint },
    { encoding: "jsonParsed", commitment: "confirmed" },
  ]);
  const amount = res.value.reduce((sum, a) => sum + Number(a.account.data.parsed.info.tokenAmount.uiAmountString || 0), 0);
  const balance = { amount, accounts: res.value.length, checkedAt: new Date().toISOString() };
  if (cache.size > 5000) cache.clear();
  cache.set(key, { at: Date.now(), balance });
  return balance;
}

/** The wallet's membership; a signed-out caller (null) is on the free tier. */
export async function getMembership(wallet: string | null, opts: { refresh?: boolean } = {}): Promise<Membership> {
  const skpt = skptConfig();
  const free = tierFor(0);
  if (!wallet) return { tier: free, next: nextTier(free), balance: null, skpt, note: "Sign in with your wallet to use your SKPT tier." };
  if (!skpt.mint) return { tier: free, next: nextTier(free), balance: null, skpt, note: "SKPT is not launched yet, so every wallet is on the free tier." };
  try {
    const balance = await readSkptBalance(wallet, opts.refresh);
    const tier = tierFor(balance.amount);
    return { tier, next: nextTier(tier), balance, skpt, note: null };
  } catch (e) {
    console.error("SKPT balance read failed", e);
    return {
      tier: free,
      next: nextTier(free),
      balance: null,
      skpt,
      note: "Your SKPT balance could not be read right now, so the free tier applies. Try again in a moment.",
    };
  }
}
