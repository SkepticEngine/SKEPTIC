/**
 * Database schema (Supabase Postgres, managed with Drizzle).
 *
 * Users are wallets: the address proven by the wallet sign-in is the key. Row Level
 * Security is on for every table with no policies, so Supabase's public API keys can
 * read nothing; only the SKEPTIC server (connecting as the database owner) can.
 */
import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, check, customType, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const users = pgTable("users", {
  /** Base58 Solana wallet address from the signed-in session. */
  wallet: text("wallet").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  /** Sessions issued before this moment are revoked (set on sign-out: signs out every device). */
  sessionsValidAfter: timestamp("sessions_valid_after", { withTimezone: true }),
}).enableRLS();

/** Tokens a user keeps an eye on. Spec: save tokens, manually refresh research. */
export const watchlistItems = pgTable(
  "watchlist_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wallet: text("wallet")
      .notNull()
      .references(() => users.wallet, { onDelete: "cascade" }),
    mint: text("mint").notNull(),
    /** Name/symbol at the time of saving, so the list reads well without a fetch. */
    label: text("label"),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    /** Last manual refresh, and what it found (risk level, price, holders…). */
    refreshedAt: timestamp("refreshed_at", { withTimezone: true }),
    snapshot: jsonb("snapshot"),
  },
  (t) => [uniqueIndex("watchlist_wallet_mint").on(t.wallet, t.mint), index("watchlist_wallet_added").on(t.wallet, t.addedAt)],
).enableRLS();

/**
 * Saved research. Spec: save investigation reports and utility verification reports,
 * view previous findings, reopen completed investigations. The report is stored as it
 * was when saved, so it can be reopened exactly; a refresh adds a newer copy.
 */
export const caseFiles = pgTable(
  "case_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wallet: text("wallet")
      .notNull()
      .references(() => users.wallet, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    /** Mint for investigations; mint, URL, repo or program for utility reports. */
    target: text("target").notNull(),
    title: text("title").notNull(),
    /** Headline result at save time (risk level or verification class). */
    verdict: text("verdict"),
    report: jsonb("report").notNull(),
    /** Stored Proof of Utility report id, when the case file points at one. */
    reportId: text("report_id"),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("case_files_kind", sql`${t.kind} in ('investigation', 'utility', 'combined')`),
    index("case_files_wallet_saved").on(t.wallet, t.savedAt),
    index("case_files_wallet_target").on(t.wallet, t.target),
  ],
).enableRLS();

/**
 * Proof of Utility reports (public: anyone with the id can open one). Moved here from
 * the JSON files in .data/utility. The full report is kept as it was produced.
 */
export const utilityReports = pgTable(
  "utility_reports",
  {
    id: text("id").primaryKey(),
    /** What was checked: mint:, url:, github: or program: (see targetKey()). */
    targetKey: text("target_key").notNull(),
    classification: text("classification").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    report: jsonb("report").notNull(),
  },
  (t) => [index("utility_reports_target_created").on(t.targetKey, t.createdAt)],
).enableRLS();

/** Live Test evidence files (screenshots, logs) referenced by utility reports. */
export const utilityArtifacts = pgTable("utility_artifacts", {
  name: text("name").primaryKey(),
  bytes: integer("bytes").notNull(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

/**
 * Request counters for rate limiting: one row per (bucket, caller, window). `key` is
 * `w:<wallet>` for signed-in callers, `ip:<address>` otherwise. Old windows are pruned.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    bucket: text("bucket").notNull(),
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.bucket, t.key, t.windowStart] }), index("rate_limits_window").on(t.windowStart)],
).enableRLS();

/**
 * Who did what: sign-ins, saved-research changes, verifications, Live Tests, and
 * requests refused by the rate limiter. Append only; never holds signatures or secrets.
 */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    /** Signed-in wallet, when there is one. */
    wallet: text("wallet"),
    /** Caller IP (from the proxy headers), for abuse review. */
    ip: text("ip"),
    action: text("action").notNull(),
    /** What it acted on: a mint, report id, case file id, URL… */
    target: text("target"),
    outcome: text("outcome").notNull().default("ok"),
    meta: jsonb("meta"),
  },
  (t) => [index("audit_logs_at").on(t.at), index("audit_logs_wallet_at").on(t.wallet, t.at), index("audit_logs_action_at").on(t.action, t.at)],
).enableRLS();

/* ---------------- usage allowances ---------------- */

/**
 * One row per counted use of a tier allowance: a basic scan (per UTC day) or a
 * lightweight utility check (per UTC month). `subject` is what was used (a mint, a
 * report target); the unique key makes repeating the same subject in the same period
 * free. `key` is `w:<wallet>`, `ip:<address>` for callers who are not signed in, or
 * `x:<user id>` for people who tag the X bot.
 */
export const usageEvents = pgTable(
  "usage_events",
  {
    key: text("key").notNull(),
    kind: text("kind").notNull(),
    period: text("period").notNull(),
    subject: text("subject").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.key, t.kind, t.period, t.subject] }),
    check("usage_events_kind", sql`${t.kind} in ('scan', 'utility_check')`),
  ],
).enableRLS();

/* ---------------- intelligence credits (SC) ---------------- */

/**
 * A wallet's credits. `balance` is spendable; `reserved` is held by operations that are
 * running. Both are whole SC and can never go negative.
 */
export const creditAccounts = pgTable(
  "credit_accounts",
  {
    wallet: text("wallet")
      .primaryKey()
      .references(() => users.wallet, { onDelete: "cascade" }),
    balance: integer("balance").notNull().default(0),
    reserved: integer("reserved").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("credit_balance_nonneg", sql`${t.balance} >= 0`), check("credit_reserved_nonneg", sql`${t.reserved} >= 0`)],
).enableRLS();

/**
 * A paid operation: reserved before it runs, then charged (a result was delivered) or
 * released (it failed). (wallet, idempotency_key) is unique, so retrying the same
 * request can never charge twice.
 */
export const creditOperations = pgTable(
  "credit_operations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wallet: text("wallet")
      .notNull()
      .references(() => users.wallet, { onDelete: "cascade" }),
    service: text("service").notNull(),
    target: text("target"),
    listPrice: integer("list_price").notNull(),
    discountPct: integer("discount_pct").notNull(),
    price: integer("price").notNull(),
    status: text("status").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    /** What the charge delivered (report id, case file id…). */
    resultRef: text("result_ref"),
    failure: text("failure"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [
    check("credit_operations_status", sql`${t.status} in ('reserved', 'charged', 'released')`),
    uniqueIndex("credit_operations_idem").on(t.wallet, t.idempotencyKey),
    index("credit_operations_wallet_created").on(t.wallet, t.createdAt),
  ],
).enableRLS();

/** Billing history: every change to a balance, with the balance after it. */
export const creditTransactions = pgTable(
  "credit_transactions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    wallet: text("wallet")
      .notNull()
      .references(() => users.wallet, { onDelete: "cascade" }),
    type: text("type").notNull(),
    /** Signed SC: + for purchases and refunds, − for charges. */
    amount: integer("amount").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    description: text("description").notNull(),
    operationId: uuid("operation_id"),
    paymentId: uuid("payment_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("credit_transactions_type", sql`${t.type} in ('purchase', 'charge', 'refund', 'adjustment')`),
    index("credit_transactions_wallet_created").on(t.wallet, t.createdAt),
  ],
).enableRLS();

/**
 * USDC purchases of a credit package. `reference` is a one-off public key put on the
 * transfer (Solana Pay style) so the payment can be found on-chain; `tx_signature` is
 * unique, so one transfer can never pay for two orders.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    wallet: text("wallet")
      .notNull()
      .references(() => users.wallet, { onDelete: "cascade" }),
    packageId: text("package_id").notNull(),
    credits: integer("credits").notNull(),
    usdCents: integer("usd_cents").notNull(),
    /** USDC base units (6 decimals). */
    usdcAmount: bigint("usdc_amount", { mode: "number" }).notNull(),
    cluster: text("cluster").notNull(),
    usdcMint: text("usdc_mint").notNull(),
    recipient: text("recipient").notNull(),
    reference: text("reference").notNull().unique(),
    status: text("status").notNull().default("pending"),
    txSignature: text("tx_signature").unique(),
    failure: text("failure"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (t) => [
    check("payments_status", sql`${t.status} in ('pending', 'confirmed', 'expired', 'failed')`),
    index("payments_wallet_created").on(t.wallet, t.createdAt),
  ],
).enableRLS();

/**
 * Emergency switches: a feature listed here with `disabled = true` answers "temporarily
 * unavailable" within ~30 seconds, without a redeploy (see lib/features.ts and
 * `npm run feature`).
 */
export const featureSwitches = pgTable("feature_switches", {
  feature: text("feature").primaryKey(),
  disabled: boolean("disabled").notNull().default(true),
  /** Shown to users while the feature is off. */
  reason: text("reason"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

/**
 * Public scan history: one row per basic Investigate scan run on the FREE tier, shown to
 * everyone as "recently investigated". Anonymous by design: no wallet, IP or user id is
 * stored, only the token and the result. Scans by SKPT holders are not recorded.
 */
export const publicScans = pgTable(
  // anonymous on purpose: see the comment above
  "public_scans",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    mint: text("mint").notNull(),
    name: text("name"),
    symbol: text("symbol"),
    image: text("image"),
    level: text("level").notNull(),
    score: integer("score").notNull(),
    /** One plain sentence: the finding that drives the level (shown in Discover). */
    line: text("line"),
    /** Token price in USD at scan time, to show how far it has moved since. */
    priceUsd: doublePrecision("price_usd"),
    scannedAt: timestamp("scanned_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("public_scans_scanned_at_idx").on(t.scannedAt), index("public_scans_mint_idx").on(t.mint, t.scannedAt)],
).enableRLS();

/**
 * The last DISCOVER feed built for each length (30 / 45 / 60 tokens), so a server that
 * has just started (or a quiet site) answers at once with the last feed while a fresh one
 * is built, instead of making the first visitor wait for a cold build.
 */
export const discoverSnapshots = pgTable("discover_snapshots", {
  tokens: integer("tokens").primaryKey(),
  feed: jsonb("feed").notNull(),
  builtAt: timestamp("built_at", { withTimezone: true }).notNull(),
}).enableRLS();

/* ---------------- X bot ---------------- */

/**
 * Small values the X bot worker keeps between runs: the last mention handled, and its
 * X sign-in (encrypted, see lib/bot/x-auth.ts). Only the worker reads this.
 */
export const xBotState = pgTable("x_bot_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

/**
 * One row per mention the X bot answers, written BEFORE the reply is posted. The primary
 * key is what stops a second reply after a crash or restart; the rows also count replies
 * for the hourly and per-person limits.
 */
export const xBotReplies = pgTable(
  "x_bot_replies",
  {
    /** The mention being answered (X post id). */
    postId: text("post_id").primaryKey(),
    /** X user id of the person who tagged the bot. */
    authorId: text("author_id").notNull(),
    kind: text("kind").notNull(),
    mint: text("mint"),
    /** sending → posted | failed. A row left on "sending" (a crash) is never retried. */
    status: text("status").notNull().default("sending"),
    replyId: text("reply_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("x_bot_replies_created_at_idx").on(t.createdAt),
    index("x_bot_replies_author_idx").on(t.authorId, t.createdAt),
    check("x_bot_replies_kind", sql`${t.kind} in ('scan', 'no_ca', 'not_a_token', 'limit', 'unavailable', 'verify', 'verify_limit', 'verify_busy')`),
    check("x_bot_replies_status", sql`${t.status} in ('sending', 'posted', 'failed')`),
  ],
).enableRLS();
