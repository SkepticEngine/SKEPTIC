/**
 * Feature switches: turn one part of SKEPTIC off while it is live (an outage at a data
 * provider, a cost spike, a security issue) without touching the code.
 *
 * Two ways, either is enough:
 *   - SKEPTIC_DISABLED=live_test,payments   (hosting setting; applies after a redeploy)
 *   - npm run feature -- off live_test "Sandbox maintenance"   (database; applies within
 *     ~30 seconds on every server, no redeploy). `npm run feature -- on live_test` undoes it.
 *
 * A switched-off feature answers 503 `feature_disabled` with a plain message; everything
 * else keeps working. Pages read the list from /api/membership and grey out the controls.
 */
import { db, hasDatabase, schema } from "./db";

export const FEATURES = {
  investigate: "Investigate",
  dev_dna: "DEV DNA",
  shadow_holders: "Shadow Holders",
  discover: "Discover",
  verify: "Proof of Utility checks",
  live_test: "Live Test",
  paid: "Paid research (credits)",
  combined: "Combined Intelligence Report",
  payments: "Buying credits",
  watchlist: "Watchlist changes",
  case_files: "Saving Case Files",
  sign_in: "Wallet sign-in",
  evm: "Investigate on Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain and Elysium",
} as const;

export type FeatureId = keyof typeof FEATURES;
export type Disabled = Partial<Record<FeatureId, string | null>>;

const CACHE_MS = 30_000;
let cache: { at: number; value: Disabled } | null = null;

const isFeature = (s: string): s is FeatureId => s in FEATURES;

/**
 * Features that start switched OFF and stay off until someone turns them on: with
 * SKEPTIC_ENABLED=evm (hosting setting), or `npm run feature -- enable evm` (a database row
 * with disabled = false). `npm run feature -- on evm` removes the row: off again.
 * While off they are in the disabled list like any switched-off feature.
 */
export const OPT_IN: readonly FeatureId[] = ["evm"];
const NOT_ON = "Not switched on yet";

function enabledByEnv(): Set<FeatureId> {
  const out = new Set<FeatureId>();
  for (const raw of (process.env.SKEPTIC_ENABLED ?? "").split(",")) {
    const id = raw.trim().toLowerCase();
    if (isFeature(id)) out.add(id);
  }
  return out;
}

/** True when the feature is on now (for code that changes what it does rather than answering 503). */
export async function featureOn(id: FeatureId): Promise<boolean> {
  return !(id in (await disabledFeatures()));
}

function fromEnv(): Disabled {
  const out: Disabled = {};
  for (const raw of (process.env.SKEPTIC_DISABLED ?? "").split(",")) {
    const id = raw.trim().toLowerCase();
    if (isFeature(id)) out[id] = null;
  }
  return out;
}

/** Every switched-off feature, with the reason to show (null: the default message). */
export async function disabledFeatures(): Promise<Disabled> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value: Disabled = fromEnv();
  const enabled = enabledByEnv();
  for (const id of OPT_IN) if (!enabled.has(id) && !(id in value)) value[id] = NOT_ON;
  if (hasDatabase()) {
    try {
      const rows = await db().select().from(schema.featureSwitches);
      for (const r of rows) {
        if (!isFeature(r.feature)) continue;
        if (r.disabled) value[r.feature] = r.reason ?? value[r.feature] ?? null;
        // an opt-in feature turned on in the database (the hosting setting SKEPTIC_DISABLED still wins)
        else if (OPT_IN.includes(r.feature) && value[r.feature] === NOT_ON) delete value[r.feature];
      }
    } catch (e) {
      // the switches must never take the app down: fall back to the hosting setting
      console.error("feature switches unreadable", e);
    }
  }
  cache = { at: Date.now(), value };
  return value;
}

/** A 503 response when any of `ids` is switched off, else null. */
export async function featureGate(...ids: FeatureId[]): Promise<Response | null> {
  const off = await disabledFeatures();
  const hit = ids.find((id) => id in off);
  if (!hit) return null;
  const reason = off[hit];
  return Response.json(
    {
      error: "feature_disabled",
      feature: hit,
      message: `${FEATURES[hit]} is temporarily unavailable${reason ? `: ${reason}` : ""}. Nothing was charged. Please try again later.`,
    },
    { status: 503, headers: { "cache-control": "no-store", "retry-after": "300" } },
  );
}

/** Clears this server's cached copy (used by the CLI and tests). */
export function forgetFeatureCache() {
  cache = null;
}
