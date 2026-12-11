import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Stateless signed tokens: `base64url(JSON payload).base64url(HMAC-SHA256)`.
 * The payload is readable by anyone holding the token, so it must never carry
 * secrets. It only proves the server issued it and that it was not altered.
 */

const MIN_SECRET_BYTES = 32;

function secret(): Buffer {
  const raw = process.env.AUTH_SECRET;
  if (!raw) throw new Error("AUTH_SECRET is not set (web/.env.local).");
  const buf = Buffer.from(raw, "utf8");
  if (buf.length < MIN_SECRET_BYTES) {
    throw new Error(`AUTH_SECRET must be at least ${MIN_SECRET_BYTES} bytes.`);
  }
  return buf;
}

/** Each token type gets its own key, so a nonce token can never pass as a session. */
function mac(purpose: string, data: string): Buffer {
  return createHmac("sha256", secret()).update(`${purpose}\n${data}`).digest();
}

export type TokenPayload = { exp: number } & Record<string, unknown>;

export function signToken(purpose: string, payload: TokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${mac(purpose, body).toString("base64url")}`;
}

/** Returns the payload only if the signature matches and `exp` (unix seconds) is in the future. */
export function verifyToken<T extends TokenPayload>(purpose: string, token: string | undefined): T | null {
  if (!token || token.length > 4096) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;

  const body = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1), "base64url");
  const expected = mac(purpose, body);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object") return null;
  const exp = (payload as TokenPayload).exp;
  if (typeof exp !== "number" || exp <= nowSeconds()) return null;
  return payload as T;
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}
