// Run from web/: npm run test:safe-fetch. No outside network: a local server stands in for the website.
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import zlib from "node:zlib";
import { pinnedGet, safeFetch } from "../src/lib/utility/http";

let server: http.Server;
let port = 0;
const seenHosts: string[] = [];

before(async () => {
  server = http.createServer((req, res) => {
    seenHosts.push(req.headers.host ?? "");
    if (req.url === "/gzip") {
      res.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" });
      res.end(zlib.gzipSync("<title>packed</title>"));
    } else if (req.url === "/redirect") {
      res.writeHead(302, { location: "/elsewhere" });
      res.end();
    } else if (req.url === "/not-modified") {
      res.writeHead(304);
      res.end();
    } else if (req.url === "/hang") {
      // never answers
    } else {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("from the pinned address");
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as AddressInfo).port;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

const LOCAL = { address: "127.0.0.1", family: 4 as const };
const timeout = () => AbortSignal.timeout(3_000);

test("connects to the pinned address and never looks the name up again", async () => {
  // .invalid never resolves (RFC 6761): reaching the server proves no second lookup happened.
  const res = await pinnedGet(new URL(`http://rebind.invalid:${port}/`), LOCAL, {}, timeout());
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "from the pinned address");
  assert.equal(seenHosts.at(-1), `rebind.invalid:${port}`, "the Host header keeps the original name");
});

test("undoes gzip like fetch() did", async () => {
  const res = await pinnedGet(new URL(`http://site.invalid:${port}/gzip`), LOCAL, {}, timeout());
  assert.equal(await res.text(), "<title>packed</title>");
});

test("returns redirects without following them", async () => {
  const res = await pinnedGet(new URL(`http://site.invalid:${port}/redirect`), LOCAL, {}, timeout());
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/elsewhere");
});

test("a 304 has no body and does not throw", async () => {
  const res = await pinnedGet(new URL(`http://site.invalid:${port}/not-modified`), LOCAL, {}, timeout());
  assert.equal(res.status, 304);
  assert.equal(res.body, null);
});

test("gives up when the server does not answer in time", async () => {
  await assert.rejects(
    pinnedGet(new URL(`http://site.invalid:${port}/hang`), LOCAL, {}, AbortSignal.timeout(200)),
    (e: Error) => e.name === "AbortError" || e.name === "TimeoutError",
  );
});

test("safeFetch still refuses local, private and odd-port targets", async () => {
  for (const url of ["http://127.0.0.1/", "http://localhost/", "http://10.0.0.1/", "http://[::1]/", "http://192.168.1.1/"]) {
    const out = await safeFetch(url);
    assert.equal(out.ok, false, url);
    assert.equal(!out.ok && out.kind, "blocked_target", url);
  }
  const odd = await safeFetch(`http://example.com:${port}/`);
  assert.equal(!odd.ok && odd.kind, "blocked_target");
});
