import { cookies } from "next/headers";
import { connection } from "next/server";
import type { Session } from "./types";
import { isRevoked } from "./revocation";
import { nowSeconds, signToken, verifyToken } from "./token";

export const SESSION_COOKIE = "skeptic_session";
export const NONCE_COOKIE = "skeptic_siws";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

const SESSION_PURPOSE = "session:v1";
export const NONCE_PURPOSE = "siws-nonce:v1";

export type { Session };

type SessionPayload = { sub: string; iat: number; exp: number };

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export function createSessionToken(address: string): string {
  const iat = nowSeconds();
  return signToken(SESSION_PURPOSE, { sub: address, iat, exp: iat + SESSION_TTL_SECONDS });
}

export function readSessionToken(token: string | undefined): Session | null {
  const p = verifyToken<SessionPayload>(SESSION_PURPOSE, token);
  if (!p || typeof p.sub !== "string") return null;
  return { address: p.sub, expiresAt: p.exp };
}

/** Current session from the request cookie, or null. Request-time API: call it inside <Suspense>. */
export async function getSession(): Promise<Session | null> {
  // The expiry check reads the clock; mark the render as request-time first, or a
  // prerender with a session cookie present fails ("Date.now() while prerendering").
  await connection();
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  const p = verifyToken<SessionPayload>(SESSION_PURPOSE, token);
  if (!p || typeof p.sub !== "string") return null;
  // signed out since this token was issued (on any device)
  if (await isRevoked(p.sub, typeof p.iat === "number" ? p.iat : 0)) return null;
  return { address: p.sub, expiresAt: p.exp };
}
