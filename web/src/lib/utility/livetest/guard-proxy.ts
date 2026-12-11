/**
 * Network guard for the Live Test browser: a local forward proxy that every
 * browser connection must go through.
 *
 * Why a proxy and not only Playwright request routing: routing sees requests,
 * but Chromium resolves DNS and opens sockets itself, so a hostname that
 * resolves (or re-resolves, "DNS rebinding") to 127.0.0.1 or 10.x would slip
 * past a URL check. Behind this proxy Chromium never resolves names: the proxy
 * resolves each host once, refuses private / loopback / link-local / reserved
 * addresses and non-standard ports, and then connects to the exact IP it
 * checked. It also caps the total bytes transferred per test.
 *
 * Listens on 127.0.0.1 only, on a random port, for the duration of one test.
 */
import { lookup } from "node:dns/promises";
import http from "node:http";
import net from "node:net";
import { isPublicAddress } from "../http";

export type GuardStats = { connections: number; bytes: number; refused: { target: string; why: string }[]; byteLimitReached: boolean };

export type GuardProxy = { port: number; stats: GuardStats; close: () => Promise<void> };

const ALLOWED_PORTS = new Set([80, 443]);

export function isLocalHostname(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  return h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".home.arpa") || (!h.includes(".") && !net.isIP(h));
}

/** Resolve a host to one public IP, or explain why it is refused. */
export async function resolvePublic(host: string, port: number): Promise<{ ok: true; ip: string } | { ok: false; why: string }> {
  const h = host.replace(/^\[|\]$/g, "");
  if (!ALLOWED_PORTS.has(port)) return { ok: false, why: `port ${port} is not allowed (only 80/443)` };
  if (isLocalHostname(h)) return { ok: false, why: "local hostname" };
  if (net.isIP(h)) return isPublicAddress(h) ? { ok: true, ip: h } : { ok: false, why: "private or reserved IP address" };
  try {
    const addrs = await lookup(h, { all: true });
    if (!addrs.length) return { ok: false, why: "did not resolve" };
    if (addrs.some((a) => !isPublicAddress(a.address))) return { ok: false, why: "resolves to a private or reserved address" };
    return { ok: true, ip: addrs[0].address };
  } catch (e) {
    return { ok: false, why: `DNS lookup failed (${(e as { code?: string }).code ?? "error"})` };
  }
}

export async function startGuardProxy(opts: { maxBytes: number }): Promise<GuardProxy> {
  const stats: GuardStats = { connections: 0, bytes: 0, refused: [], byteLimitReached: false };
  const sockets = new Set<net.Socket>();
  const track = (s: net.Socket) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
    s.on("error", () => {});
  };
  const count = (s: net.Socket) =>
    s.on("data", (d: Buffer) => {
      stats.bytes += d.length;
      if (stats.bytes > opts.maxBytes) {
        stats.byteLimitReached = true;
        s.destroy();
      }
    });
  const refuse = (target: string, why: string) => {
    if (stats.refused.length < 100) stats.refused.push({ target, why });
  };

  const server = http.createServer(async (req, res) => {
    // Plain-http proxy request: the request line carries an absolute URL.
    let u: URL;
    try {
      u = new URL(req.url ?? "");
      if (u.protocol !== "http:") throw new Error();
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (stats.byteLimitReached) {
      refuse(u.host, "byte limit reached");
      res.writeHead(403).end();
      return;
    }
    const port = Number(u.port || 80);
    const r = await resolvePublic(u.hostname, port);
    if (!r.ok) {
      refuse(u.host, r.why);
      res.writeHead(403, { "content-type": "text/plain" }).end("Blocked by SKEPTIC Live Test sandbox");
      return;
    }
    stats.connections++;
    const headers = { ...req.headers };
    delete headers["proxy-connection"];
    delete headers["proxy-authorization"];
    const up = http.request(
      { host: r.ip, port, method: req.method, path: `${u.pathname}${u.search}`, headers: { ...headers, host: u.host }, timeout: 20_000 },
      (upRes) => {
        res.writeHead(upRes.statusCode ?? 502, upRes.headers);
        upRes.on("data", (d: Buffer) => {
          stats.bytes += d.length;
          if (stats.bytes > opts.maxBytes) {
            stats.byteLimitReached = true;
            upRes.destroy();
            res.destroy();
          }
        });
        upRes.pipe(res);
      },
    );
    up.on("error", () => res.headersSent ? res.destroy() : res.writeHead(502).end());
    up.on("timeout", () => up.destroy());
    req.pipe(up);
  });

  // HTTPS (and WebSocket over TLS): CONNECT host:port tunnels.
  server.on("connect", async (req: http.IncomingMessage, client: net.Socket, head: Buffer) => {
    track(client);
    const target = req.url ?? "";
    const m = target.match(/^\[?([^\]]+?)\]?:(\d+)$/);
    if (!m) {
      client.end("HTTP/1.1 400 Bad Request\r\n\r\n");
      return;
    }
    const [, host, portStr] = m;
    const port = Number(portStr);
    if (stats.byteLimitReached) {
      refuse(target, "byte limit reached");
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    const r = await resolvePublic(host, port);
    if (!r.ok) {
      refuse(target, r.why);
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    stats.connections++;
    const up = net.connect({ host: r.ip, port, timeout: 20_000 }, () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) up.write(head);
      up.pipe(client);
      client.pipe(up);
    });
    track(up);
    count(up);
    up.on("timeout", () => up.destroy());
    up.on("error", () => client.destroy());
    client.on("error", () => up.destroy());
    client.on("close", () => up.destroy());
  });
  server.on("connection", track);
  server.on("clientError", (_e, s) => s.destroy());

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const port = (server.address() as net.AddressInfo).port;

  return {
    port,
    stats,
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  };
}
