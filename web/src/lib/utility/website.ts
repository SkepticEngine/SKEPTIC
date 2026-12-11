/**
 * Check A — Website & application detection.
 *
 * Fetches the project website (plain HTTP, no script execution), then follows a
 * few of its own links that point to an app, documentation or a demo. It records
 * whether those pages are reachable. Reachable is not the same as working:
 * whether a feature works is the Live Test's job (check B, optional per report).
 */
import { base58Candidates, jsonLdUrls, links, meta, scriptCount, title, visibleText, type Link } from "./html";
import { isBotWall, safeFetch, type FetchOutcome } from "./http";
import { isGithubUrl, isProjectSiteCandidate } from "./sources";
import { extractClaims } from "./claims-ai";
import type { CheckResult, Claim, DiscoveredSources, Evidence, Observation } from "./types";

type Kind = "app" | "docs" | "demo";

/** Exported so the Discover feed can match observation labels ("<label> page reachable"). */
export const KIND_LABEL: Record<Kind, string> = { app: "Application", docs: "Documentation", demo: "Public demo" };

const APP_TEXT =
  /^(launch|open|enter|go to|use|try|start)\b.{0,12}\b(app|dapp|platform|terminal|dashboard|bot)\b|^(app|dapp|web ?app|dashboard|trade|swap|stake|play( now)?|get started|start trading)$/i;
const DOCS_TEXT = /^(docs|documentation|developer docs|read the docs|whitepaper|litepaper|gitbook|guide|api( docs)?)$|\b(docs|documentation|whitepaper|litepaper)\b/i;
const DEMO_TEXT = /\b(demo|playground|sandbox|try it( now)?|live preview)\b/i;

/** Product-feature words a site may claim. Recorded as claims; v1 cannot test them. */
const FEATURE_CLAIMS: { id: string; re: RegExp; claim: string }[] = [
  { id: "ai", re: /\b(ai[- ]powered|ai agent|ai chat|chatbot|llm|gpt|artificial intelligence)\b/i, claim: "AI functionality" },
  { id: "trading-bot", re: /\b(trading bot|sniper bot|sniping bot|copy[- ]trad(e|ing))\b/i, claim: "Trading bot" },
  { id: "staking", re: /\bstak(e|ing)\b/i, claim: "Staking" },
  { id: "swap", re: /\b(swap|dex aggregator|exchange tokens)\b/i, claim: "Token swap" },
  { id: "game", re: /\b(play[- ]to[- ]earn|p2e|web3 game|on-?chain game)\b/i, claim: "Game" },
  { id: "launchpad", re: /\blaunchpad\b/i, claim: "Launchpad" },
  { id: "analytics", re: /\b(analytics dashboard|on-?chain analytics|token scanner)\b/i, claim: "Analytics tool" },
  { id: "wallet", re: /\b(non-custodial wallet|crypto wallet app)\b/i, claim: "Wallet application" },
];

const PARKED = /\b(this domain (is|may be) for sale|buy this domain|domain is parked|parked free|hugedomains|sedo domain parking|domain has expired)\b/i;

const MAX_CANDIDATES = 4;

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Registrable-ish domain: last two labels (good enough to tell "own subdomain" from "elsewhere"). */
function rootDomain(h: string): string {
  return h.split(".").slice(-2).join(".");
}

function classifyLink(l: Link, siteRoot: string): Kind | null {
  const u = new URL(l.href);
  const h = u.hostname.replace(/^www\./, "");
  const path = u.pathname.toLowerCase();
  const own = rootDomain(h) === siteRoot;
  const text = l.text.trim();
  if (h.endsWith("gitbook.io") || (own && (h.startsWith("docs.") || /^\/(docs|documentation|whitepaper)\b/.test(path)))) return "docs";
  if (/\.pdf$/.test(path) && /whitepaper|litepaper/i.test(`${text} ${path}`)) return "docs";
  if (own && (h.startsWith("app.") || /^\/(app|dapp|dashboard)\b/.test(path))) return "app";
  if (text && APP_TEXT.test(text)) return "app";
  if (text && DEMO_TEXT.test(text)) return "demo";
  if (text && DOCS_TEXT.test(text)) return "docs";
  return null;
}

function failureWeight(r: Extract<FetchOutcome, { ok: false }>): { weight: Observation["weight"]; why: string } {
  if (r.kind === "http" && isBotWall(r.status, r.headers, r.body)) {
    return { weight: "blocked", why: `Bot protection (HTTP ${r.status}) prevented an automated read` };
  }
  if (r.kind === "http" && (r.status === 404 || r.status === 410)) {
    return { weight: "conflicts", why: `The server answered HTTP ${r.status} (page not found)` };
  }
  if (r.kind === "blocked_target") return { weight: "blocked", why: `Not fetched for safety: ${r.message}` };
  return { weight: "blocked", why: r.message };
}

function ev(label: string, url: string): Evidence {
  return { label, url };
}

export type WebsiteCheck = { check: CheckResult; claims: Claim[] };

export async function checkWebsite(sources: DiscoveredSources): Promise<WebsiteCheck> {
  const started = Date.now();
  const checkedAt = new Date().toISOString();
  const observations: Observation[] = [];
  const claims: Claim[] = [];
  const limitations = [
    "Pages are read as plain HTML. Scripts are not executed, so content rendered in the browser is not seen.",
    "A reachable page shows a product is published, not that it works. Functional testing is the Live Test (B), run only when requested.",
  ];

  const sites = sources.websites.slice(0, 2);
  if (!sites.length) {
    return {
      check: {
        id: "website",
        letter: "A",
        name: "Website & application detection",
        status: "not_applicable",
        result: "No project website was supplied or listed for this token.",
        observations,
        checkedAt,
        durationMs: Date.now() - started,
        evidence: [],
        limitations,
      },
      claims,
    };
  }

  let anyHomepageRead = false;
  const featureSeen = new Set<string>();

  for (const site of sites) {
    const home = await safeFetch(site.url);
    const siteClaim: Claim = { id: `website:${host(site.url)}`, claim: `Project website at ${host(site.url)}`, source: site.source, status: "unverified", basis: "" };
    claims.push(siteClaim);

    if (!home.ok) {
      // A homepage that is down (any error, including 404 "not deployed" pages) prevents the check:
      // it is recorded as a limitation, never as a contradiction. Sites go down for many reasons.
      const { why } = failureWeight(home);
      const pageTitle = home.body ? title(home.body) : null;
      const detail =
        home.kind === "blocked_target"
          ? `${why}.`
          : `${why}${pageTitle ? ` — page title "${pageTitle}"` : ""}. The site may be down, moved or not deployed; nothing about the product can be concluded from this.`;
      observations.push({ label: `Website ${host(site.url)} is down or unreadable`, weight: "blocked", detail, evidence: [ev("Website (as listed)", site.url)] });
      siteClaim.status = "untestable";
      siteClaim.basis = why;
      continue;
    }

    const text = visibleText(home.body);
    const pageTitle = title(home.body);
    if (PARKED.test(text.slice(0, 5000)) || PARKED.test(pageTitle ?? "")) {
      observations.push({
        label: `Website ${host(site.url)} is a parked or for-sale domain`,
        weight: "conflicts",
        detail: `The page reads as a domain-parking page ("${pageTitle ?? "no title"}"), not the project's site.`,
        evidence: [ev("Website", home.url)],
      });
      siteClaim.status = "contradicted";
      siteClaim.basis = "The domain shows a parking / for-sale page.";
      continue;
    }

    anyHomepageRead = true;
    const scripts = scriptCount(home.body);
    const shell = text.length < 300 && scripts >= 2;
    const desc = meta(home.body, "description") ?? meta(home.body, "og:description");
    observations.push({
      label: `Website ${host(home.url)} reachable`,
      weight: "neutral",
      detail:
        `HTTP ${home.status} in ${home.ms} ms. Title: "${pageTitle ?? "none"}".` +
        (desc ? ` Description: "${desc.slice(0, 160)}".` : "") +
        (shell ? " The page is rendered by scripts; its content is not visible to a plain HTTP read." : "") +
        (home.redirects.length ? ` Redirected to ${home.url}.` : ""),
      evidence: [ev("Website", home.url)],
    });
    siteClaim.status = "supported";
    siteClaim.basis = `Reachable (HTTP ${home.status}) at ${checkedAt}.`;

    // Product claims written on the homepage: AI-extracted (each tied to a quote from the
    // page), with the keyword rules as the fallback when the AI is unavailable.
    const ai = await extractClaims(`${pageTitle ?? ""}. ${desc ?? ""}. ${text}`, { host: host(home.url), title: pageTitle });
    if (ai.ok) {
      for (const c of ai.claims) {
        const id = `feature:ai:${c.claim.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`;
        if (featureSeen.has(id)) continue;
        featureSeen.add(id);
        claims.push({
          id,
          claim: c.claim,
          source: `project website (${host(home.url)}), extracted by AI`,
          status: "untestable",
          basis: `The site states: "${c.quote}". Whether it works needs a Live Test (check B).`,
        });
      }
      observations.push({
        label: `${ai.claims.length} product claim${ai.claims.length === 1 ? "" : "s"} extracted from ${host(home.url)}`,
        weight: "neutral",
        detail:
          `Read by an AI model (${ai.model}); every claim is kept only if its quote appears on the page.` +
          (ai.dropped ? ` ${ai.dropped} suggested claim${ai.dropped === 1 ? " was" : "s were"} dropped because the quote was not found on the page.` : ""),
        evidence: [ev("Website", home.url)],
      });
    }
    for (const f of ai.ok ? [] : FEATURE_CLAIMS) {
      if (!featureSeen.has(f.id) && f.re.test(`${pageTitle ?? ""} ${desc ?? ""} ${text.slice(0, 50_000)}`)) {
        featureSeen.add(f.id);
        claims.push({
          id: `feature:${f.id}`,
          claim: f.claim,
          source: `project website (${host(home.url)})`,
          status: "untestable",
          basis: "Mentioned on the website. Whether it works needs a Live Test (check B).",
        });
      }
    }

    // Links: GitHub, socials, product pages. Structured data (JSON-LD) counts too: many
    // sites list their GitHub organisation only there.
    const siteRoot = rootDomain(host(home.url));
    const pageLinks = links(home.body, home.url);
    const declared = jsonLdUrls(home.body)
      .filter((u) => isGithubUrl(u))
      .map((href) => ({ href, text: "structured data" }));
    for (const l of [...pageLinks, ...declared]) {
      if (isGithubUrl(l.href)) {
        const m = new URL(l.href).pathname.split("/").filter(Boolean);
        if (m.length >= 1 && !["sponsors", "features", "about", "login", "topics"].includes(m[0])) {
          const repoUrl = `https://github.com/${m.slice(0, 2).join("/")}`;
          if (!sources.github.some((g) => g.url.toLowerCase().replace(/\/$/, "") === repoUrl.toLowerCase())) {
            sources.github.push({ url: repoUrl, source: `project website (${host(home.url)})` });
          }
        }
      } else if (!isProjectSiteCandidate(l.href) && !sources.socials.some((s) => s.url === l.href)) {
        sources.socials.push({ type: host(l.href), url: l.href, source: `project website (${host(home.url)})` });
      }
    }

    const candidates = new Map<Kind, Link[]>();
    for (const l of pageLinks) {
      if (l.href.replace(/\/$/, "") === home.url.replace(/\/$/, "")) continue;
      if (isGithubUrl(l.href) || !isProjectSiteCandidate(l.href)) continue;
      const k = classifyLink(l, siteRoot);
      if (!k) continue;
      const list = candidates.get(k) ?? [];
      if (!list.some((x) => x.href === l.href)) list.push(l);
      candidates.set(k, list);
    }
    // Prefer the project's own domain for each kind.
    const picks: { kind: Kind; link: Link }[] = [];
    for (const kind of ["app", "docs", "demo"] as Kind[]) {
      const list = (candidates.get(kind) ?? []).sort(
        (a, b) => Number(rootDomain(host(b.href)) === siteRoot) - Number(rootDomain(host(a.href)) === siteRoot),
      );
      if (list[0]) picks.push({ kind, link: list[0] });
    }
    const textForPrograms: string[] = [text];

    for (const { kind, link } of picks.slice(0, MAX_CANDIDATES)) {
      const r = await safeFetch(link.href);
      const claim: Claim = {
        id: `${kind}:${host(link.href)}`,
        claim: `${KIND_LABEL[kind]} available`,
        source: `project website link "${link.text || link.href}"`,
        status: "unverified",
        basis: "",
      };
      claims.push(claim);
      const offsite = rootDomain(host(link.href)) !== siteRoot && !host(link.href).endsWith("gitbook.io");

      if (!r.ok) {
        const { weight, why } = failureWeight(r);
        observations.push({ label: `${KIND_LABEL[kind]} link not readable`, weight, detail: `${link.href}: ${why}`, evidence: [ev(`${KIND_LABEL[kind]} link`, link.href)] });
        claim.status = weight === "conflicts" ? "contradicted" : "untestable";
        claim.basis = why;
        continue;
      }
      if (r.url.replace(/\/$/, "") === home.url.replace(/\/$/, "")) {
        observations.push({ label: `${KIND_LABEL[kind]} link leads back to the homepage`, weight: "neutral", detail: `${link.href} redirects to ${r.url}.`, evidence: [ev(`${KIND_LABEL[kind]} link`, link.href)] });
        claim.basis = "The link only returns to the homepage.";
        continue;
      }
      const pText = visibleText(r.body);
      const pTitle = title(r.body);
      const pShell = pText.length < 300 && scriptCount(r.body) >= 2;
      const isPdf = /pdf/i.test(r.contentType);
      if (kind === "docs" && !isPdf && !pShell && pText.length < 400) {
        observations.push({ label: "Documentation link has little content", weight: "neutral", detail: `${r.url} returned only ${pText.length} characters of text.`, evidence: [ev("Documentation", r.url)] });
        claim.basis = "The page is reachable but nearly empty.";
        continue;
      }
      textForPrograms.push(pText);
      observations.push({
        label: `${KIND_LABEL[kind]} page reachable`,
        weight: "supports",
        detail:
          `${r.url} answered HTTP ${r.status}${isPdf ? " (PDF document)" : `, title "${pTitle ?? "none"}"`}.` +
          (pShell ? " It is a script-rendered app shell: the page exists, its features were not exercised." : "") +
          (offsite ? " Hosted on a different domain than the website; linked from it." : ""),
        evidence: [ev(KIND_LABEL[kind], r.url)],
      });
      claim.status = "supported";
      claim.basis = `Page reachable (HTTP ${r.status}). Availability only; functionality not tested.`;
    }

    // Program ids written on the site or its docs, close to the word "program".
    const mint = sources.token?.mint;
    for (const t of textForPrograms) {
      for (const m of t.matchAll(/program/gi)) {
        const win = t.slice(Math.max(0, m.index - 160), m.index + 200);
        for (const c of base58Candidates(win)) {
          if (c === mint || sources.programs.some((p) => p.id === c) || sources.programs.length >= 6) continue;
          sources.programs.push({ id: c, source: `project website text (${host(home.url)})` });
        }
      }
    }
  }

  const has = (w: Observation["weight"]) => observations.some((o) => o.weight === w);
  const status: CheckResult["status"] = has("conflicts")
    ? "contradiction"
    : has("supports")
      ? "evidence"
      : !anyHomepageRead || has("blocked")
        ? "blocked"
        : "no_evidence";

  const supported = claims.filter((c) => c.status === "supported" && !c.id.startsWith("website:")).map((c) => c.claim.toLowerCase());
  const result =
    status === "contradiction"
      ? `Conflict observed: ${observations.filter((o) => o.weight === "conflicts").map((o) => o.label).join("; ")}.`
      : status === "evidence"
        ? `Website reachable; published product pages found: ${[...new Set(supported)].join(", ")}.`
        : status === "blocked"
          ? `Could not be read reliably: ${observations.filter((o) => o.weight === "blocked").map((o) => o.detail.replace(/\.$/, "")).join("; ")}.`
          : "Website reachable, but no linked application, documentation or demo page was found.";

  return {
    check: {
      id: "website",
      letter: "A",
      name: "Website & application detection",
      status,
      result,
      observations,
      checkedAt,
      durationMs: Date.now() - started,
      evidence: observations.flatMap((o) => o.evidence),
      limitations,
    },
    claims,
  };
}
