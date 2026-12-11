/**
 * Sign-in of the bot account on X (OAuth 2.0 with PKCE; X closed OAuth 1.0a to new apps).
 *
 * The owner approves the app once with `npm run x-bot -- --login`. X then hands out a
 * two-hour access token and a refresh token that changes on every use, so the latest
 * pair has to be stored: in x_bot_state, encrypted with a key made from X_CLIENT_SECRET.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import type { BotStore } from "./store";
import { XPauseError, xError } from "./x-error";

const TOKEN_URL = "https://api.x.com/2/oauth2/token";
const SCOPES = "tweet.read tweet.write users.read offline.access";
const STATE_KEY = "oauth";
/** Renew this long before the access token runs out. */
const EARLY_MS = 5 * 60_000;
const SIGN_IN_AGAIN = "Sign in again with: npm run x-bot -- --login";

export type XApp = { clientId: string; clientSecret: string };
export type Tokens = { access: string; refresh: string; expiresAt: number };

const keyFrom = (secret: string) => scryptSync(secret, "skeptic-x-bot", 32);

export function seal(value: string, secret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const data = Buffer.concat([c.update(value, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}

export function unseal(sealed: string, secret: string): string {
  const raw = Buffer.from(sealed, "base64");
  const d = createDecipheriv("aes-256-gcm", keyFrom(secret), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}

export function authorizeUrl(app: XApp, redirectUri: string) {
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(16).toString("base64url");
  const url = new URL("https://x.com/i/oauth2/authorize");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: app.clientId,
    redirect_uri: redirectUri,
    scope: SCOPES,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString().replaceAll("+", "%20");
  return { url: url.href, verifier, state };
}

async function tokenRequest(app: XApp, form: Record<string, string>): Promise<Tokens> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${app.clientId}:${app.clientSecret}`).toString("base64")}` },
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const e = await xError("Sign-in", res);
    if (res.status === 400 || res.status === 401) throw new XPauseError(`${e.message}. ${SIGN_IN_AGAIN}`, 10 * 60_000);
    throw e;
  }
  const body = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
  if (!body.refresh_token) throw new Error("X gave no refresh token");
  return { access: body.access_token, refresh: body.refresh_token, expiresAt: Date.now() + body.expires_in * 1000 };
}

export const exchangeCode = (app: XApp, code: string, verifier: string, redirectUri: string) =>
  tokenRequest(app, { grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier });

export const saveTokens = (store: BotStore, app: XApp, tokens: Tokens) => store.set(STATE_KEY, seal(JSON.stringify(tokens), app.clientSecret));

/** Returns a function that gives a valid access token, renewing and storing it when needed. */
export function accessTokens(store: BotStore, app: XApp): () => Promise<string> {
  let current: Tokens | null = null;
  let unsaved = false;
  return async () => {
    if (!current) {
      const sealed = await store.get(STATE_KEY);
      if (!sealed) throw new XPauseError(`The bot account is not signed in. ${SIGN_IN_AGAIN}`, 10 * 60_000);
      try {
        current = JSON.parse(unseal(sealed, app.clientSecret)) as Tokens;
      } catch {
        throw new XPauseError(`The stored sign-in does not match X_CLIENT_SECRET. ${SIGN_IN_AGAIN}`, 10 * 60_000);
      }
    }
    if (current.expiresAt - Date.now() < EARLY_MS) {
      try {
        current = await tokenRequest(app, { grant_type: "refresh_token", refresh_token: current.refresh });
        unsaved = true;
      } catch (e) {
        // read the stored pair again next time: --login may have replaced it
        if (e instanceof XPauseError) current = null;
        throw e;
      }
    }
    if (unsaved) {
      // the old refresh token is spent: without this row the next start would need a new sign-in
      await saveTokens(store, app, current);
      unsaved = false;
    }
    return current.access;
  };
}
