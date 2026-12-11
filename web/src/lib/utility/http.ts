/**
 * Safe HTTP fetching for project websites.
 *
 * - http/https only, standard ports only
 * - every hostname (including each redirect hop) is resolved and rejected if it
 *   points to a private, loopback, link-local or otherwise non-public address
 * - the connection goes to the exact address that was checked: the host is never
 *   resolved a second time, so a name that re-resolves to 127.0.0.1 or 10.x
 *   between the check and the request ("DNS rebinding") cannot reach the server's network
 * - manual redirects (max 5), per-request timeout, response size cap
 * - the body is read as text only; page scripts are never executed
 */
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { Readable, pipeline } from "node:stream";
import zlib from "node:zlib";

export const USER_AGENT = "SKEPTIC-ProofOfUtility/1.0 (+research; no script execution)";
const MAX_BYTES = 1_500_000;
const TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 5;

export type FetchOutcome =
  | {
      ok: true;
      url: string; // final URL after redirects
      status: number;
      headers: Headers;
      contentType: string;
      body: string;
      truncated: boolean;
      redirects: string[];
      ms: number;
    }
  | {
      ok: false;
      url: string;
      /** dns: name did not resolve; refused/reset/tls: connection-level; timeout; blocked_target: unsafe address; http: non-2xx */
      kind: "dns" | "connection" | "tls" | "timeout" | "blocked_target" | "invalid_url" | "http" | "too_many_redirects";
      status?: number;
      headers?: Headers;
      body?: string;
      message: string;
      redirects: string[];
      ms: number;
    };

export function normalizeUrl(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.username || u.password) return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

function privateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function privateV6(ip: string): boolean {
  const s = ip.toLowerCase();
  if (s === "::" || s === "::1") return true;
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]);
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s);
}

export function isPublicAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return !privateV4(ip);
  if (v === 6) return !privateV6(ip);
  return false;
}

class UnsafeTarget extends Error {}

/** The checked address a request must connect to. */
export type PinnedAddress = { address: string; family: 4 | 6 };

/** Checks the host and returns the public address to connect to. */
async function assertPublicHost(u: URL): Promise<PinnedAddress> {
  if (u.port && u.port !== "80" && u.port !== "443") throw new UnsafeTarget(`Non-standard port ${u.port} is not fetched`);
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new UnsafeTarget("Local hostnames are not fetched");
  }
  const literal = isIP(host);
  if (literal) {
    if (!isPublicAddress(host)) throw new UnsafeTarget("Private or reserved addresses are not fetched");
    return { address: host, family: literal as 4 | 6 };
  }
  const addrs = await lookup(host, { all: true }); // throws ENOTFOUND for NXDOMAIN
  if (!addrs.length || addrs.some((a) => !isPublicAddress(a.address))) {
    throw new UnsafeTarget("Host resolves to a private or reserved address");
  }
  return { address: addrs[0].address, family: addrs[0].family as 4 | 6 };
}

/** Statuses whose Response may not carry a body. */
const NULL_BODY = new Set([204, 205, 304]);

/**
 * GET `u` over a socket to `pin`, the address assertPublicHost approved. The URL keeps its
 * hostname, so the Host header and TLS (SNI and certificate check) are unchanged; only the
 * name lookup is replaced. Redirects are not followed. Exported for the tests.
 */
export function pinnedGet(u: URL, pin: PinnedAddress, headers: Record<string, string>, signal: AbortSignal): Promise<Response> {
  const lookupPinned = ((_host: string, opts: { all?: boolean }, cb: (...args: unknown[]) => void) => {
    if (opts?.all) cb(null, [{ address: pin.address, family: pin.family }]);
    else cb(null, pin.address, pin.family);
  }) as unknown as LookupFunction;

  const client = u.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(
      u,
      { method: "GET", headers: { ...headers, "accept-encoding": "gzip, deflate, br" }, signal, lookup: lookupPinned },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status < 200 || status > 599) {
          res.destroy();
          reject(new Error(`Unexpected HTTP status ${status}`));
          return;
        }
        const out = new Headers();
        for (const [name, value] of Object.entries(res.headers)) {
          if (value === undefined) continue;
          for (const v of Array.isArray(value) ? value : [value]) out.append(name, v);
        }
        if (NULL_BODY.has(status)) {
          res.resume();
          resolve(new Response(null, { status, statusText: res.statusMessage, headers: out }));
          return;
        }
        // fetch() undid compression itself; here it is done by hand.
        const encoding = (res.headers["content-encoding"] ?? "").toLowerCase().trim();
        const decoder =
          encoding === "gzip" || encoding === "x-gzip"
            ? zlib.createGunzip()
            : encoding === "deflate"
              ? zlib.createInflate()
              : encoding === "br"
                ? zlib.createBrotliDecompress()
                : null;
        const stream: Readable = decoder ? pipeline(res, decoder, () => {}) : res;
        const body = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
        resolve(new Response(body, { status, statusText: res.statusMessage, headers: out }));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

async function readCapped(res: Response): Promise<{ text: string; truncated: boolean }> {
  if (!res.body) return { text: "", truncated: false };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      chunks.push(value.subarray(0, value.byteLength - (size - MAX_BYTES)));
      truncated = true;
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  return { text: new TextDecoder("utf-8", { fatal: false }).decode(buf), truncated };
}

function classifyError(e: unknown): { kind: "dns" | "connection" | "tls" | "timeout"; message: string } {
  const err = e as Error & { cause?: { code?: string; message?: string }; code?: string };
  const code = err.cause?.code ?? err.code ?? "";
  if (err.name === "TimeoutError" || err.name === "AbortError" || code === "UND_ERR_CONNECT_TIMEOUT") {
    return { kind: "timeout", message: `No response within ${TIMEOUT_MS / 1000}s` };
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ENODATA") {
    return { kind: "dns", message: `Domain did not resolve (${code})` };
  }
  if (/CERT|SSL|TLS|ERR_TLS/i.test(code) || /certificate|ssl/i.test(err.cause?.message ?? "")) {
    return { kind: "tls", message: `TLS/certificate error (${code || "TLS"})` };
  }
  return { kind: "connection", message: `Connection failed (${code || err.cause?.message || err.message})` };
}

/** GET a public URL safely. Never throws. */
export async function safeFetch(rawUrl: string, opts: { accept?: string } = {}): Promise<FetchOutcome> {
  const started = Date.now();
  const redirects: string[] = [];
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) {
    return { ok: false, url: rawUrl, kind: "invalid_url", message: "Not a valid http(s) URL", redirects, ms: 0 };
  }
  let current = normalized;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const u = new URL(current);
    let pin: PinnedAddress;
    try {
      pin = await assertPublicHost(u);
    } catch (e) {
      const ms = Date.now() - started;
      if (e instanceof UnsafeTarget) return { ok: false, url: current, kind: "blocked_target", message: e.message, redirects, ms };
      const c = classifyError(e);
      return { ok: false, url: current, ...c, redirects, ms };
    }

    let res: Response;
    try {
      res = await pinnedGet(u, pin, {
        "user-agent": USER_AGENT,
        accept: opts.accept ?? "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5",
        "accept-language": "en",
      }, AbortSignal.timeout(TIMEOUT_MS));
    } catch (e) {
      return { ok: false, url: current, ...classifyError(e), redirects, ms: Date.now() - started };
    }

    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel().catch(() => {});
      const next = new URL(res.headers.get("location")!, current);
      if (next.protocol !== "http:" && next.protocol !== "https:") {
        return { ok: false, url: current, kind: "invalid_url", message: "Redirect to a non-http URL", redirects, ms: Date.now() - started };
      }
      next.hash = "";
      redirects.push(next.toString());
      current = next.toString();
      continue;
    }

    let text = "";
    let truncated = false;
    try {
      ({ text, truncated } = await readCapped(res));
    } catch (e) {
      return { ok: false, url: current, ...classifyError(e), redirects, ms: Date.now() - started };
    }
    const ms = Date.now() - started;
    const contentType = res.headers.get("content-type") ?? "";
    if (!res.ok) {
      return {
        ok: false,
        url: current,
        kind: "http",
        status: res.status,
        headers: res.headers,
        body: text.slice(0, 20_000),
        message: `HTTP ${res.status}`,
        redirects,
        ms,
      };
    }
    return { ok: true, url: current, status: res.status, headers: res.headers, contentType, body: text, truncated, redirects, ms };
  }

  return { ok: false, url: current, kind: "too_many_redirects", message: `More than ${MAX_REDIRECTS} redirects`, redirects, ms: Date.now() - started };
}

/** True when a response looks like a bot-protection interstitial rather than the site itself. */
export function isBotWall(status: number | undefined, headers: Headers | undefined, body: string | undefined): boolean {
  if (headers?.get("cf-mitigated") === "challenge") return true;
  const b = (body ?? "").slice(0, 20_000);
  if ((status === 403 || status === 503 || status === 429) && /cloudflare|cf-chl|just a moment|ddos-guard|captcha|access denied|vercel security checkpoint/i.test(b)) {
    return true;
  }
  return /<title>\s*(just a moment|attention required|vercel security checkpoint)/i.test(b);
}
