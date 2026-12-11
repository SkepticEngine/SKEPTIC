/**
 * Credit package purchases paid in USDC on Solana.
 *
 *   1. createPayment   the server records an order and builds the transfer transaction
 *                      (USDC from the buyer to the SKEPTIC treasury, tagged with a one-off
 *                      `reference` key and a memo). The buyer's wallet only signs it.
 *   2. submitPayment   the server sends the signed transaction, waits for confirmation,
 *                      verifies the transfer on-chain and adds the credits.
 *   3. confirmPayment  recovery: finds the transfer by its reference (for example after a
 *                      timeout) and settles the order.
 *
 * Credits are added only after the transfer is read back from the chain: right token,
 * right recipient, exact amount, signed by the buyer, carrying the order's reference.
 * One transaction signature can settle one order only (unique column), and an order is
 * credited once (status guard), so a payment can never be counted twice.
 *
 * Configuration:
 *   SKEPTIC_TREASURY_WALLET  wallet that receives USDC (payments are off without it)
 *   PAYMENT_CLUSTER          mainnet (default) or devnet
 *   PAYMENT_USDC_MINT        devnet only: a test USDC mint
 */
import { Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { PACKAGES, type PackageId } from "../access/config";
import { addCredits } from "../credits";
import { db, hasDatabase, schema } from "../db";
import { call, parseCluster, type Cluster } from "../solana/cluster";

export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
export const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const SYSTEM_PROGRAM = new PublicKey("11111111111111111111111111111111");

const USDC: Record<Cluster, string> = {
  mainnet: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  devnet: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
};
const USDC_DECIMALS = 6;
/** How long an order waits for its transfer before it expires (a late transfer still settles it). */
const ORDER_TTL_MS = 15 * 60_000;

export class PaymentError extends Error {
  constructor(
    readonly code:
      | "payments_disabled"
      | "invalid_package"
      | "not_found"
      | "insufficient_usdc"
      | "invalid_transaction"
      | "send_failed"
      | "not_confirmed"
      | "verification_failed",
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PaymentError";
  }
}

export type PaymentConfig = { enabled: boolean; cluster: Cluster; usdcMint: string; treasury: string | null; reason: string | null };

export function paymentConfig(): PaymentConfig {
  const cluster = parseCluster(process.env.PAYMENT_CLUSTER);
  const override = (process.env.PAYMENT_USDC_MINT ?? "").trim();
  const usdcMint = cluster === "devnet" && override ? override : USDC[cluster];
  const treasury = (process.env.SKEPTIC_TREASURY_WALLET ?? "").trim() || null;
  let reason: string | null = null;
  if (!hasDatabase()) reason = "Payments need the database.";
  else if (!treasury) reason = "USDC payments are not switched on yet (no treasury wallet configured).";
  else if (!isKey(treasury)) reason = "The configured treasury wallet is not a valid Solana address.";
  return { enabled: !reason, cluster, usdcMint, treasury, reason };
}

function isKey(s: string): boolean {
  try {
    return PublicKey.isOnCurve(new PublicKey(s).toBytes());
  } catch {
    return false;
  }
}

export function ata(owner: PublicKey, mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([owner.toBytes(), TOKEN_PROGRAM.toBytes(), mint.toBytes()], ATA_PROGRAM)[0];
}

export type Payment = typeof schema.payments.$inferSelect;

export type PaymentView = {
  id: string;
  packageId: string;
  credits: number;
  usd: number;
  usdc: string;
  status: Payment["status"];
  cluster: string;
  txSignature: string | null;
  createdAt: string;
  confirmedAt: string | null;
};

export const viewOf = (p: Payment): PaymentView => ({
  id: p.id,
  packageId: p.packageId,
  credits: p.credits,
  usd: p.usdCents / 100,
  usdc: (p.usdcAmount / 10 ** USDC_DECIMALS).toFixed(2),
  status: p.status,
  cluster: p.cluster,
  txSignature: p.txSignature,
  createdAt: p.createdAt.toISOString(),
  confirmedAt: p.confirmedAt?.toISOString() ?? null,
});

function requireEnabled(): PaymentConfig & { treasury: string } {
  const cfg = paymentConfig();
  if (!cfg.enabled || !cfg.treasury) throw new PaymentError("payments_disabled", cfg.reason ?? "Payments are off.", 503);
  return cfg as PaymentConfig & { treasury: string };
}

/** The unsigned transfer for an order, with a fresh blockhash. */
async function buildTransaction(p: Payment): Promise<string> {
  const buyer = new PublicKey(p.wallet);
  const mint = new PublicKey(p.usdcMint);
  const treasury = new PublicKey(p.recipient);
  const from = ata(buyer, mint);
  const to = ata(treasury, mint);

  const createTo = new TransactionInstruction({
    programId: ATA_PROGRAM,
    keys: [
      { pubkey: buyer, isSigner: true, isWritable: true },
      { pubkey: to, isSigner: false, isWritable: true },
      { pubkey: treasury, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]), // CreateIdempotent
  });

  const data = Buffer.alloc(10);
  data.writeUInt8(12, 0); // TransferChecked
  data.writeBigUInt64LE(BigInt(p.usdcAmount), 1);
  data.writeUInt8(USDC_DECIMALS, 9);
  const transfer = new TransactionInstruction({
    programId: TOKEN_PROGRAM,
    keys: [
      { pubkey: from, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: to, isSigner: false, isWritable: true },
      { pubkey: buyer, isSigner: true, isWritable: false },
      // Solana Pay style reference: lets the order be found on-chain
      { pubkey: new PublicKey(p.reference), isSigner: false, isWritable: false },
    ],
    data,
  });

  const memo = new TransactionInstruction({
    programId: MEMO_PROGRAM,
    keys: [],
    data: Buffer.from(`SKEPTIC credits ${p.credits} SC · order ${p.id}`, "utf8"),
  });

  const { value } = await call<{ value: { blockhash: string; lastValidBlockHeight: number } }>(
    p.cluster as Cluster,
    "getLatestBlockhash",
    [{ commitment: "confirmed" }],
  );
  const tx = new Transaction({ feePayer: buyer, blockhash: value.blockhash, lastValidBlockHeight: value.lastValidBlockHeight });
  tx.add(createTo, transfer, memo);
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}

async function usdcBalance(cluster: Cluster, wallet: PublicKey, mint: PublicKey): Promise<bigint> {
  const res = await call<{ value: { account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } }[] }>(
    cluster,
    "getTokenAccountsByOwner",
    [wallet.toBase58(), { mint: mint.toBase58() }, { encoding: "jsonParsed", commitment: "confirmed" }],
  );
  return res.value.reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount), BigInt(0));
}

/** Records an order for a package and returns the transaction for the buyer to sign. */
export async function createPayment(wallet: string, packageId: string): Promise<{ payment: PaymentView; transaction: string }> {
  const cfg = requireEnabled();
  const pkg = PACKAGES.find((p) => p.id === (packageId as PackageId));
  if (!pkg) throw new PaymentError("invalid_package", "That credit package does not exist.", 400);
  const usdcAmount = pkg.usd * 10 ** USDC_DECIMALS;

  const have = await usdcBalance(cfg.cluster, new PublicKey(wallet), new PublicKey(cfg.usdcMint));
  if (have < BigInt(usdcAmount)) {
    throw new PaymentError(
      "insufficient_usdc",
      `The ${pkg.name} package costs ${pkg.usd} USDC and this wallet holds ${(Number(have) / 1e6).toFixed(2)} USDC${cfg.cluster === "devnet" ? " (devnet)" : ""}.`,
      402,
    );
  }

  await expireOld(wallet);
  await db().insert(schema.users).values({ wallet }).onConflictDoNothing();
  const [p] = await db()
    .insert(schema.payments)
    .values({
      wallet,
      packageId: pkg.id,
      credits: pkg.credits,
      usdCents: pkg.usd * 100,
      usdcAmount,
      cluster: cfg.cluster,
      usdcMint: cfg.usdcMint,
      recipient: cfg.treasury,
      reference: Keypair.generate().publicKey.toBase58(),
      expiresAt: new Date(Date.now() + ORDER_TTL_MS),
    })
    .returning();
  return { payment: viewOf(p), transaction: await buildTransaction(p) };
}

async function getOwn(wallet: string, id: string): Promise<Payment> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new PaymentError("not_found", "That order was not found.", 404);
  const [p] = await db()
    .select()
    .from(schema.payments)
    .where(and(eq(schema.payments.id, id), eq(schema.payments.wallet, wallet)));
  if (!p) throw new PaymentError("not_found", "That order was not found.", 404);
  return p;
}

async function expireOld(wallet: string) {
  await db()
    .update(schema.payments)
    .set({ status: "expired" })
    .where(and(eq(schema.payments.wallet, wallet), eq(schema.payments.status, "pending"), lt(schema.payments.expiresAt, new Date())));
}

/** Sends the buyer-signed transaction, waits for it, then settles the order. */
export async function submitPayment(wallet: string, id: string, signedBase64: string): Promise<PaymentView> {
  requireEnabled();
  const p = await getOwn(wallet, id);
  if (p.status === "confirmed") return viewOf(p);

  let tx: Transaction;
  try {
    tx = Transaction.from(Buffer.from(signedBase64, "base64"));
  } catch {
    throw new PaymentError("invalid_transaction", "The signed transaction could not be read.", 400);
  }
  // It must be this order's transfer, paid and signed by this wallet.
  const keys = tx.compileMessage().accountKeys.map((k) => k.toBase58());
  if (!tx.feePayer || tx.feePayer.toBase58() !== wallet || !keys.includes(p.reference) || !tx.verifySignatures(true)) {
    throw new PaymentError("invalid_transaction", "That transaction is not the one prepared for this order.", 400);
  }

  let signature: string;
  try {
    signature = await call<string>(p.cluster as Cluster, "sendTransaction", [
      tx.serialize().toString("base64"),
      { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 5 },
    ]);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    // sent before (a retry): settle from the chain instead
    if (/already been processed/i.test(msg)) return confirmPayment(wallet, id);
    if (/blockhash/i.test(msg)) throw new PaymentError("send_failed", "The transaction expired before it was sent. Start the purchase again.", 409);
    throw new PaymentError("send_failed", `The transaction was rejected by Solana: ${msg.replace(/^sendTransaction:\s*/, "").slice(0, 300)}`, 502);
  }

  // Wait for confirmation (about 1–15 s normally).
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const st = await call<{ value: ({ confirmationStatus?: string; err: unknown } | null)[] }>(p.cluster as Cluster, "getSignatureStatuses", [
      [signature],
    ]).catch(() => null);
    const s = st?.value[0];
    if (s?.err) throw new PaymentError("send_failed", "The transfer failed on-chain; no USDC was moved and no credits were added.", 502);
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return settle(p, signature);
}

/** Recovery: looks the order's reference up on-chain and settles it if the transfer is there. */
export async function confirmPayment(wallet: string, id: string): Promise<PaymentView> {
  requireEnabled();
  const p = await getOwn(wallet, id);
  if (p.status === "confirmed") return viewOf(p);
  const sigs = await call<{ signature: string; err: unknown }[]>(p.cluster as Cluster, "getSignaturesForAddress", [
    p.reference,
    { limit: 10, commitment: "confirmed" },
  ]);
  const ok = sigs.find((s) => !s.err);
  if (!ok) throw new PaymentError("not_confirmed", "No transfer for this order was found on-chain yet.", 404);
  return settle(p, ok.signature);
}

type ParsedIx = { program?: string; programId: string; parsed?: { type?: string; info?: Record<string, unknown> } };
type ParsedTx = {
  meta: { err: unknown; innerInstructions?: { instructions: ParsedIx[] }[] } | null;
  transaction: { message: { accountKeys: { pubkey: string }[]; instructions: ParsedIx[] } };
};

/** Reads the transaction back from the chain and credits the order if it pays it exactly. */
async function settle(p: Payment, signature: string): Promise<PaymentView> {
  const tx = await call<ParsedTx | null>(p.cluster as Cluster, "getTransaction", [
    signature,
    { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 1 },
  ]);
  if (!tx) throw new PaymentError("not_confirmed", "The transfer is not confirmed yet. Check again in a few seconds.", 409);
  if (tx.meta?.err) throw new PaymentError("verification_failed", "The transfer failed on-chain; no credits were added.", 400);

  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey);
  const dest = ata(new PublicKey(p.recipient), new PublicKey(p.usdcMint)).toBase58();
  const all = [...tx.transaction.message.instructions, ...(tx.meta?.innerInstructions ?? []).flatMap((i) => i.instructions)];
  const paid = all.some((ix) => {
    if (ix.programId !== TOKEN_PROGRAM.toBase58() || ix.parsed?.type !== "transferChecked") return false;
    // The reference key rides on the transfer as an extra account, which the parser reports
    // as a multisig signer: the paying owner is then "multisigAuthority".
    const info = ix.parsed.info as {
      destination?: string;
      mint?: string;
      authority?: string;
      multisigAuthority?: string;
      tokenAmount?: { amount?: string };
    };
    const owner = info.authority ?? info.multisigAuthority;
    return info.destination === dest && info.mint === p.usdcMint && owner === p.wallet && info.tokenAmount?.amount === String(p.usdcAmount);
  });
  if (!paid || !keys.includes(p.reference)) {
    await db().update(schema.payments).set({ status: "failed", failure: `Transaction ${signature} does not pay this order.` }).where(eq(schema.payments.id, p.id));
    throw new PaymentError("verification_failed", "That transaction does not pay this order (wrong token, recipient or amount).", 400);
  }

  return db().transaction(async (dbtx) => {
    const [row] = await dbtx
      .update(schema.payments)
      .set({ status: "confirmed", txSignature: signature, confirmedAt: new Date(), failure: null })
      .where(and(eq(schema.payments.id, p.id), inArray(schema.payments.status, ["pending", "expired", "failed"])))
      .returning();
    if (!row) {
      const [current] = await dbtx.select().from(schema.payments).where(eq(schema.payments.id, p.id));
      return viewOf(current); // already credited
    }
    const name = PACKAGES.find((k) => k.id === row.packageId)?.name ?? row.packageId;
    await addCredits(dbtx, row.wallet, row.credits, `${name} package · ${(row.usdcAmount / 1e6).toFixed(2)} USDC${row.cluster === "devnet" ? " (devnet)" : ""}`, row.id);
    return viewOf(row);
  });
}

export async function listPayments(wallet: string, limit = 20): Promise<PaymentView[]> {
  if (!hasDatabase()) return [];
  await expireOld(wallet);
  const rows = await db()
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.wallet, wallet))
    .orderBy(desc(schema.payments.createdAt))
    .limit(limit);
  return rows.map(viewOf);
}
