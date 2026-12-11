/**
 * Server-side access checks shared by the route handlers: who is calling, their
 * membership tier, and turning access errors into JSON responses.
 */
import { jsonError } from "../auth/request";
import { getSession } from "../auth/session";
import { CreditError } from "../credits";
import { clientIp } from "../guard";
import { getMembership, type Membership } from "../membership";
import { PaymentError } from "../payments/usdc";
import { usageKey } from "../usage";
import { PAID_ACTIONS } from "./config";

export type Caller = {
  wallet: string | null;
  ip: string | null;
  /** Who allowances are counted against. */
  key: string;
  membership: Membership;
};

export async function caller(request: Request): Promise<Caller> {
  const wallet = (await getSession())?.address ?? null;
  const ip = clientIp(request);
  return { wallet, ip, key: usageKey(wallet, ip), membership: await getMembership(wallet) };
}

/** The client's idempotency key for a paid request (header), so a retry is never charged twice. */
export function idempotencyKey(request: Request): string | null {
  const k = request.headers.get("idempotency-key")?.trim();
  return k && /^[A-Za-z0-9:_.-]{8,120}$/.test(k) ? k : null;
}

export function signInRequired(what: string): Response {
  return jsonError(401, "not_signed_in", `Sign in with your wallet to ${what}.`);
}

export function missingKey(): Response {
  return jsonError(400, "missing_idempotency_key", "Paid requests need an Idempotency-Key header (any unique id per click).");
}

/** CreditError / PaymentError → JSON; anything else → null (the caller handles it). */
export function accessError(e: unknown): Response | null {
  if (e instanceof CreditError || e instanceof PaymentError) {
    const extra = e instanceof CreditError ? e.extra : {};
    return Response.json({ error: e.code, message: e.message, ...extra }, { status: e.status, headers: { "cache-control": "no-store" } });
  }
  return null;
}

/** Answer when a tier allowance is used up. */
export function allowanceUsed(args: {
  what: string;
  used: number;
  limit: number;
  resetsAt: string;
  tier: string;
  paidAlternative: { service: string; name: string; price: number } | null;
}): Response {
  const resets = new Date(args.resetsAt).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  // the message offers the paid way on only while paid actions are shown (the data field is unchanged)
  const alt =
    PAID_ACTIONS && args.paidAlternative ? ` You can still run an ${args.paidAlternative.name} for ${args.paidAlternative.price} SC.` : "";
  return Response.json(
    {
      error: "allowance_used",
      message: `You have used all ${args.limit} ${args.what} on the ${args.tier} tier. It resets ${resets}.${alt}`,
      used: args.used,
      limit: args.limit,
      resetsAt: args.resetsAt,
      tier: args.tier,
      paidAlternative: args.paidAlternative,
    },
    { status: 429, headers: { "cache-control": "no-store" } },
  );
}
