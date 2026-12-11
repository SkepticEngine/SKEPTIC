/**
 * Intelligence Credits (SC) ledger. Billing rules from the spec:
 *   display cost before execution · reserve before expensive operations · deduct after
 *   a chargeable result · release if the operation fails · prevent duplicate charges ·
 *   keep a transaction history.
 *
 * Every balance change runs in one database transaction that locks the account row,
 * and the balance can never go below zero (CHECK constraint). An operation is keyed by
 * (wallet, idempotency key), so retrying a request never charges twice.
 */
import { and, desc, eq, lt } from "drizzle-orm";
import { priceFor, SERVICES, type ServiceId, type Tier } from "../access/config";
import { db, hasDatabase, schema } from "../db";

export class CreditError extends Error {
  constructor(
    readonly code: "no_database" | "insufficient_credits" | "already_charged" | "in_progress" | "invalid_request",
    message: string,
    readonly status: number,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "CreditError";
  }
}

export type Operation = typeof schema.creditOperations.$inferSelect;
export type Balance = { balance: number; reserved: number };
export type HistoryItem = {
  id: number;
  type: "purchase" | "charge" | "refund" | "adjustment";
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
};

/** Reservations older than this are assumed abandoned (crashed run) and released. */
const STALE_MS = 20 * 60_000;

function requireDb() {
  if (!hasDatabase()) throw new CreditError("no_database", "Credits need the database, which is not configured.", 503);
}

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];

/** Locks (creating if needed) the wallet's account row for this transaction. */
async function lockAccount(tx: Tx, wallet: string): Promise<Balance> {
  await tx.insert(schema.users).values({ wallet }).onConflictDoNothing();
  await tx.insert(schema.creditAccounts).values({ wallet }).onConflictDoNothing();
  const [row] = await tx
    .select({ balance: schema.creditAccounts.balance, reserved: schema.creditAccounts.reserved })
    .from(schema.creditAccounts)
    .where(eq(schema.creditAccounts.wallet, wallet))
    .for("update");
  return row;
}

async function setAccount(tx: Tx, wallet: string, b: Balance) {
  await tx
    .update(schema.creditAccounts)
    .set({ balance: b.balance, reserved: b.reserved, updatedAt: new Date() })
    .where(eq(schema.creditAccounts.wallet, wallet));
}

export async function getBalance(wallet: string): Promise<Balance> {
  if (!hasDatabase()) return { balance: 0, reserved: 0 };
  await releaseStale(wallet);
  const [row] = await db()
    .select({ balance: schema.creditAccounts.balance, reserved: schema.creditAccounts.reserved })
    .from(schema.creditAccounts)
    .where(eq(schema.creditAccounts.wallet, wallet));
  return row ?? { balance: 0, reserved: 0 };
}

export async function history(wallet: string, limit = 50): Promise<HistoryItem[]> {
  if (!hasDatabase()) return [];
  const t = schema.creditTransactions;
  const rows = await db().select().from(t).where(eq(t.wallet, wallet)).orderBy(desc(t.id)).limit(limit);
  return rows.map((r) => ({
    id: r.id,
    type: r.type as HistoryItem["type"],
    amount: r.amount,
    balanceAfter: r.balanceAfter,
    description: r.description,
    createdAt: r.createdAt.toISOString(),
  }));
}

export type ReserveArgs = {
  wallet: string;
  service: ServiceId;
  tier: Tier;
  idempotencyKey: string;
  target?: string | null;
};

/** Holds the service's price. Throws insufficient_credits, already_charged or in_progress. */
export async function reserve(args: ReserveArgs): Promise<Operation> {
  requireDb();
  const key = args.idempotencyKey.trim();
  if (!/^[A-Za-z0-9:_.-]{8,120}$/.test(key)) throw new CreditError("invalid_request", "A valid request id is required.", 400);
  await releaseStale(args.wallet);
  const { listPrice, discountPct, price } = priceFor(args.service, args.tier);
  const ops = schema.creditOperations;

  return db().transaction(async (tx) => {
    const acct = await lockAccount(tx, args.wallet);
    const [existing] = await tx
      .select()
      .from(ops)
      .where(and(eq(ops.wallet, args.wallet), eq(ops.idempotencyKey, key)));
    if (existing?.status === "charged")
      throw new CreditError("already_charged", "This request was already charged; it will not be charged again.", 409, {
        operationId: existing.id,
        resultRef: existing.resultRef,
      });
    if (existing?.status === "reserved")
      throw new CreditError("in_progress", "This request is already running.", 409, { operationId: existing.id });

    if (acct.balance < price)
      throw new CreditError(
        "insufficient_credits",
        `${SERVICES[args.service].name} costs ${price} SC and your balance is ${acct.balance} SC.`,
        402,
        { price, balance: acct.balance },
      );
    await setAccount(tx, args.wallet, { balance: acct.balance - price, reserved: acct.reserved + price });

    if (existing) {
      // a released attempt retried with the same key: reserve it again
      const [op] = await tx
        .update(ops)
        .set({ status: "reserved", listPrice, discountPct, price, failure: null, settledAt: null, createdAt: new Date() })
        .where(eq(ops.id, existing.id))
        .returning();
      return op;
    }
    const [op] = await tx
      .insert(ops)
      .values({
        wallet: args.wallet,
        service: args.service,
        target: args.target ?? null,
        listPrice,
        discountPct,
        price,
        status: "reserved",
        idempotencyKey: key,
      })
      .returning();
    return op;
  });
}

/** The operation delivered a result: the reserved credits become a charge. */
export async function capture(op: Operation, resultRef?: string | null): Promise<void> {
  const ops = schema.creditOperations;
  await db().transaction(async (tx) => {
    const acct = await lockAccount(tx, op.wallet);
    const [row] = await tx
      .update(ops)
      .set({ status: "charged", resultRef: resultRef ?? null, settledAt: new Date() })
      .where(and(eq(ops.id, op.id), eq(ops.status, "reserved")))
      .returning();
    if (!row) return; // already settled
    await setAccount(tx, op.wallet, { balance: acct.balance, reserved: acct.reserved - row.price });
    const discount = row.discountPct ? ` (${row.listPrice} SC − ${row.discountPct}% holder discount)` : "";
    await tx.insert(schema.creditTransactions).values({
      wallet: op.wallet,
      type: "charge",
      amount: -row.price,
      balanceAfter: acct.balance,
      description: `${SERVICES[row.service as ServiceId]?.name ?? row.service}${row.target ? ` · ${row.target}` : ""}${discount}`,
      operationId: row.id,
    });
  });
}

/** The operation failed: give the reserved credits back. Nothing is charged. */
export async function releaseOp(op: Pick<Operation, "id" | "wallet">, failure: string): Promise<void> {
  const ops = schema.creditOperations;
  await db().transaction(async (tx) => {
    const acct = await lockAccount(tx, op.wallet);
    const [row] = await tx
      .update(ops)
      .set({ status: "released", failure: failure.slice(0, 500), settledAt: new Date() })
      .where(and(eq(ops.id, op.id), eq(ops.status, "reserved")))
      .returning();
    if (!row) return;
    await setAccount(tx, op.wallet, { balance: acct.balance + row.price, reserved: acct.reserved - row.price });
  });
}

async function releaseStale(wallet: string) {
  const ops = schema.creditOperations;
  const stale = await db()
    .select({ id: ops.id, wallet: ops.wallet })
    .from(ops)
    .where(and(eq(ops.wallet, wallet), eq(ops.status, "reserved"), lt(ops.createdAt, new Date(Date.now() - STALE_MS))));
  for (const op of stale) await releaseOp(op, "Timed out without a result; credits released.");
}

/**
 * Runs `work` as a paid operation: reserve → work → capture, or release if it throws.
 * `work` returns its result and a reference to it (report id…), stored on the charge.
 */
export async function charged<T>(
  args: ReserveArgs,
  work: (op: Operation) => Promise<{ result: T; ref?: string | null }>,
): Promise<{ result: T; operation: Operation }> {
  const op = await reserve(args);
  let out: { result: T; ref?: string | null };
  try {
    out = await work(op);
  } catch (e) {
    await releaseOp(op, e instanceof Error ? e.message : "The operation failed.").catch((err) =>
      console.error("credit release failed", err),
    );
    throw e;
  }
  await capture(op, out.ref);
  return { result: out.result, operation: { ...op, status: "charged", resultRef: out.ref ?? null } };
}

/** Adds purchased credits inside a caller's transaction (payments). Returns the new balance. */
export async function addCredits(tx: Tx, wallet: string, amount: number, description: string, paymentId: string): Promise<number> {
  const acct = await lockAccount(tx, wallet);
  const balance = acct.balance + amount;
  await setAccount(tx, wallet, { balance, reserved: acct.reserved });
  await tx.insert(schema.creditTransactions).values({ wallet, type: "purchase", amount, balanceAfter: balance, description, paymentId });
  return balance;
}

export type { Tx };
