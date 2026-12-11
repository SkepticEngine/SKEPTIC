/**
 * Locked-down Chromium for one Live Test.
 *
 * Layers, from the outside in:
 *  1. Guard proxy (guard-proxy.ts): all browser traffic goes through it; only
 *     public IPs on ports 80/443; DNS resolved and pinned by the proxy; byte cap.
 *  2. Chromium flags: proxy with no loopback bypass, no QUIC, WebRTC limited to
 *     the proxy (no direct UDP), no extensions (so no wallet extensions), no
 *     DNS prefetch, permission prompts denied.
 *  3. Context options: fresh incognito-like context, no downloads, no granted
 *     permissions, service workers blocked (so every request is visible to
 *     routing), English locale, fixed viewport.
 *  4. Request routing: request count limit; only http(s)/data/blob; local
 *     hostnames refused; top-level navigation away from the target's site
 *     refused (the site's own API calls and sub-resources on other public
 *     hosts — CDNs, its API backend — are allowed).
 *  5. Popups closed, dialogs dismissed, and the whole browser (not only the
 *     context) is closed after the test, so nothing carries over.
 *
 * Not a substitute for OS-level isolation: see LIMITATIONS in index.ts.
 */
import { isIP } from "node:net";
import type { Browser, BrowserContext, Page, Route } from "playwright";
import { isPublicAddress } from "../http";
import { isLocalHostname, startGuardProxy, type GuardProxy } from "./guard-proxy";

export type SandboxLimits = { maxRequests: number; maxBytes: number; totalMs: number };

export type SandboxState = {
  requests: number;
  limitReached: boolean;
  blocked: { url: string; why: string }[];
  offsiteNavigation: string | null;
  proxy: GuardProxy | null;
};

/** Hosting platforms where the second-level domain is shared by many unrelated sites. */
const SHARED_SUFFIXES = [
  "vercel.app", "netlify.app", "github.io", "pages.dev", "workers.dev", "onrender.com", "herokuapp.com", "web.app",
  "firebaseapp.com", "replit.app", "repl.co", "hf.space", "streamlit.app", "gitbook.io", "glitch.me", "fly.dev",
  "railway.app", "surge.sh", "azurewebsites.net", "cloudfront.net", "amplifyapp.com", "framer.website", "webflow.io",
];
const TWO_LEVEL_TLD = /\.(co|com|net|org|gov|edu|ac)\.[a-z]{2}$/;

/** The "site" a URL belongs to: registrable domain, approximated without a full public-suffix list. */
export function siteOf(url: string): string {
  let h: string;
  try {
    h = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
  const labels = h.split(".");
  const shared = SHARED_SUFFIXES.find((s) => h === s || h.endsWith(`.${s}`));
  if (shared) return labels.slice(-(shared.split(".").length + 1)).join(".");
  return labels.slice(TWO_LEVEL_TLD.test(h) ? -3 : -2).join(".");
}

const CHROMIUM_ARGS = (proxyPort: number) => [
  `--proxy-server=http://127.0.0.1:${proxyPort}`,
  // Chromium silently bypasses the proxy for loopback unless told otherwise.
  "--proxy-bypass-list=<-loopback>",
  "--disable-quic",
  "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--disable-extensions",
  "--disable-component-extensions-with-background-pages",
  "--dns-prefetch-disable",
  "--deny-permission-prompts",
  "--disable-background-networking",
  "--disable-sync",
  "--no-first-run",
  "--mute-audio",
];

/** Identifies the test honestly instead of hiding automation; sites that refuse it make the test INCONCLUSIVE. */
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36 SKEPTIC-LiveTest/1.0";

export class BrowserUnavailable extends Error {}

export async function withSandbox<T>(
  targetUrl: string,
  limits: SandboxLimits,
  log: (line: string) => void,
  run: (page: Page, state: SandboxState) => Promise<T>,
): Promise<{ value: T; state: SandboxState }> {
  const state: SandboxState = { requests: 0, limitReached: false, blocked: [], offsiteNavigation: null, proxy: null };
  const targetSite = siteOf(targetUrl);
  const block = (url: string, why: string) => {
    if (state.blocked.length < 100) state.blocked.push({ url: url.slice(0, 300), why });
  };

  let chromium: typeof import("playwright").chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw new BrowserUnavailable("Playwright is not installed on this server.");
  }

  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  try {
    state.proxy = await startGuardProxy({ maxBytes: limits.maxBytes });
    log(`Guard proxy listening on 127.0.0.1:${state.proxy.port} (public IPs, ports 80/443, ${Math.round(limits.maxBytes / 1e6)} MB cap)`);
    try {
      browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS(state.proxy.port), timeout: 30_000 });
    } catch (e) {
      throw new BrowserUnavailable(`Chromium could not start: ${(e as Error).message.split("\n")[0]}`);
    }
    context = await browser.newContext({
      acceptDownloads: false,
      permissions: [],
      serviceWorkers: "block",
      locale: "en-US",
      timezoneId: "UTC",
      viewport: { width: 1280, height: 800 },
      userAgent: USER_AGENT,
      javaScriptEnabled: true,
      bypassCSP: false,
      ignoreHTTPSErrors: false,
    });
    log(`Browser context created: Chromium headless, no extensions, no downloads, no permissions, service workers blocked`);

    const page = await context.newPage();

    await context.route("**/*", async (route: Route) => {
      const req = route.request();
      const url = req.url();
      let u: URL;
      try {
        u = new URL(url);
      } catch {
        block(url, "unparseable URL");
        return route.abort("blockedbyclient");
      }
      if (u.protocol === "data:" || u.protocol === "blob:") return route.continue();
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        block(url, `scheme ${u.protocol} not allowed`);
        return route.abort("blockedbyclient");
      }
      const host = u.hostname.replace(/^\[|\]$/g, "");
      if (isLocalHostname(host) || (isIP(host) && !isPublicAddress(host))) {
        block(url, "local hostname or private address");
        return route.abort("blockedbyclient");
      }
      if (u.port && u.port !== "80" && u.port !== "443") {
        block(url, `port ${u.port} not allowed`);
        return route.abort("blockedbyclient");
      }
      state.requests++;
      if (state.requests > limits.maxRequests) {
        if (!state.limitReached) log(`Request limit (${limits.maxRequests}) reached; further requests are refused`);
        state.limitReached = true;
        block(url, "request limit reached");
        return route.abort("blockedbyclient");
      }
      if (req.isNavigationRequest() && req.frame() === page.mainFrame() && siteOf(url) !== targetSite) {
        state.offsiteNavigation ??= url;
        log(`Refused top-level navigation away from ${targetSite}: ${url.slice(0, 200)}`);
        block(url, "navigation away from the tested site");
        return route.abort("blockedbyclient");
      }
      return route.continue();
    });

    context.on("page", (p) => {
      if (p !== page) {
        log(`Closed a popup window: ${p.url().slice(0, 200)}`);
        p.close().catch(() => {});
      }
    });
    page.on("dialog", (d) => {
      log(`Dismissed a ${d.type()} dialog`);
      d.dismiss().catch(() => {});
    });
    page.on("download", (d) => {
      log(`Refused a download: ${d.suggestedFilename()}`);
      d.cancel().catch(() => {});
    });

    let timer: NodeJS.Timeout | undefined;
    const hardStop = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new HardTimeout(`Test exceeded the ${limits.totalMs / 1000}s time limit`)), limits.totalMs);
    });
    try {
      const work = run(page, state);
      work.catch(() => {}); // if the hard stop wins, the abandoned run must not raise an unhandled rejection
      const value = await Promise.race([work, hardStop]);
      return { value, state };
    } finally {
      clearTimeout(timer);
    }
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await state.proxy?.close().catch(() => {});
    if (state.proxy?.stats.refused.length) {
      for (const r of state.proxy.stats.refused) block(r.target, `guard proxy: ${r.why}`);
    }
    log(`Browser and context discarded`);
  }
}

export class HardTimeout extends Error {}
