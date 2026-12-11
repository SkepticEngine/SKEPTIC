/**
 * The real Verify parts for the bot workers: the Proof of Utility engine, the report
 * store the website uses (so bot reports appear in Recent public reports), the FREE
 * monthly allowance and Solana. Kept apart from ./verify so the tests need none of it.
 */
import { and, gte, like, eq } from "drizzle-orm";
import { tierById } from "../access/config";
import { db, hasDatabase, schema } from "../db";
import { rpc } from "../investigate/rpc";
import { consume, release } from "../usage";
import { proofOfUtility } from "../utility";
import { evidenceStore } from "../utility/storage";
import { createVerifier, verifyLimits, type AddressKind, type Verifier } from "./verify";

const FREE = tierById("FREE");

export const addressKind: AddressKind = async (address) => {
  const { value } = await rpc<{ value: { executable: boolean } | null }>("getAccountInfo", [
    address,
    { encoding: "base64", dataSlice: { offset: 0, length: 0 } },
  ]);
  return value?.executable ? "program" : "mint";
};

/**
 * `prefix` is the allowance key prefix ("tg" or "x"). `store: false` (dry runs) runs the
 * checks without saving the report.
 */
export async function liveVerifier(prefix: "tg" | "x", opts: { store: boolean; unlimited?: (userKey: string) => boolean }): Promise<Verifier> {
  const verifier = createVerifier({
    limits: verifyLimits(prefix),
    latest: async (target) => {
      const [last] = await evidenceStore().listByTarget(target, 1);
      return last ? evidenceStore().get(last.id) : null;
    },
    unlimited: opts.unlimited,
    run: (input) => proofOfUtility(input, { store: opts.store, liveTest: false }),
    quota: {
      use: (userKey, target) => consume(userKey, "utility_check", target, FREE),
      giveBack: (userKey, target, period) => release(userKey, "utility_check", target, period),
    },
  });
  // runs of the last day by this bot, so a restart does not reset its caps
  if (hasDatabase()) {
    const t = schema.usageEvents;
    const rows = await db()
      .select({ at: t.createdAt })
      .from(t)
      .where(and(eq(t.kind, "utility_check"), like(t.key, `${prefix}:%`), gte(t.createdAt, new Date(Date.now() - 86_400_000))));
    verifier.seed(rows.map((r) => r.at.getTime()));
  }
  return verifier;
}
