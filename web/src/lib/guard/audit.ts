/**
 * Audit log: an append-only record of what callers did (sign-ins, saved-research
 * changes, verifications, Live Tests, refused requests). Written after the response
 * is sent, so it never slows a request down, and a failed write never fails one.
 * Never put signatures, cookies or other secrets in `meta`.
 */
import { after } from "next/server";
import { db, hasDatabase, schema } from "../db";
import { clientIp } from "./client";

export type AuditAction =
  | "auth.sign_in"
  | "auth.sign_out"
  | "watchlist.add"
  | "watchlist.remove"
  | "watchlist.refresh"
  | "case_file.save"
  | "case_file.delete"
  | "utility.run"
  | "combined.run"
  | "credits.charge"
  | "payment.create"
  | "payment.confirm"
  | "payment.fail"
  | "rate_limited";

export type AuditEvent = {
  action: AuditAction;
  wallet?: string | null;
  target?: string | null;
  outcome?: "ok" | "denied" | "failed";
  meta?: Record<string, unknown>;
};

export function audit(request: Request, event: AuditEvent): void {
  const row = {
    action: event.action,
    wallet: event.wallet ?? null,
    ip: clientIp(request),
    target: event.target ? event.target.slice(0, 500) : null,
    outcome: event.outcome ?? "ok",
    meta: event.meta ?? null,
  };
  after(async () => {
    if (!hasDatabase()) {
      console.info("[audit]", JSON.stringify(row));
      return;
    }
    try {
      await db().insert(schema.auditLogs).values(row);
    } catch (e) {
      console.error("audit log write failed", row.action, e);
    }
  });
}
