/**
 * Find what to check: the project's website, GitHub and programs.
 * Sources, in order: the user's input, DexScreener token profile, token metadata JSON.
 * (The project website itself adds more later, in the website check.)
 */
import { fetchMetadata } from "../investigate/metadata";
import { fetchMint } from "../investigate/mint";
import { describeError } from "../investigate/rpc";
import { normalizeUrl, safeFetch } from "./http";
import type { DiscoveredSources, UtilityInput } from "./types";

type DexInfoPair = {
  baseToken?: { address: string; name: string; symbol: string };
  info?: { websites?: { label?: string; url: string }[]; socials?: { type: string; url: string }[] };
};

const GITHUB_HOST = /^(www\.)?github\.com$/i;

export function isGithubUrl(url: string): boolean {
  try {
    return GITHUB_HOST.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Hosts that are social profiles or aggregators, never the project's own product site. */
const NOT_A_PROJECT_SITE =
  /(^|\.)(x\.com|twitter\.com|t\.me|telegram\.(me|org)|discord\.(gg|com)|medium\.com|youtube\.com|youtu\.be|tiktok\.com|instagram\.com|facebook\.com|reddit\.com|pump\.fun|dexscreener\.com|birdeye\.so|solscan\.io|coingecko\.com|coinmarketcap\.com|linktr\.ee)$/i;

export function isProjectSiteCandidate(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return !NOT_A_PROJECT_SITE.test(h) && !GITHUB_HOST.test(h);
  } catch {
    return false;
  }
}

function ipfsToHttp(uri: string): string {
  if (uri.startsWith("ipfs://")) return `https://ipfs.io/ipfs/${uri.slice(7).replace(/^ipfs\//, "")}`;
  if (uri.startsWith("ar://")) return `https://arweave.net/${uri.slice(5)}`;
  return uri;
}

function addUrl(list: { url: string; source: string }[], raw: unknown, source: string) {
  if (typeof raw !== "string") return;
  const url = normalizeUrl(raw);
  if (!url) return;
  const key = url.replace(/\/$/, "").toLowerCase();
  if (list.some((x) => x.url.replace(/\/$/, "").toLowerCase() === key)) return;
  list.push({ url, source });
}

function route(sources: DiscoveredSources, raw: unknown, source: string, socialType?: string) {
  if (typeof raw !== "string" || !raw.trim()) return;
  const url = normalizeUrl(raw);
  if (!url) return;
  if (isGithubUrl(url)) return addUrl(sources.github, url, source);
  if (isProjectSiteCandidate(url) && !socialType) return addUrl(sources.websites, url, source);
  if (!sources.socials.some((s) => s.url === url)) sources.socials.push({ type: socialType ?? new URL(url).hostname, url, source });
}

export async function discoverSources(input: UtilityInput): Promise<DiscoveredSources> {
  const sources: DiscoveredSources = { token: null, websites: [], github: [], programs: [], socials: [], notes: [] };

  if (input.url) route(sources, input.url, "user input");
  if (input.github) addUrl(sources.github, input.github, "user input");
  if (input.programId) sources.programs.push({ id: input.programId, source: "user input" });

  if (!input.mint) return sources;
  sources.token = { mint: input.mint, name: null, symbol: null };

  // DexScreener token profile (websites + socials the team registered).
  try {
    const res = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${input.mint}`, {
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (!res.ok) throw new Error(`DexScreener responded with HTTP ${res.status}`);
    const pairs = ((await res.json()) as DexInfoPair[] | null) ?? [];
    const own = pairs.find((p) => p.baseToken?.address === input.mint);
    if (own?.baseToken) Object.assign(sources.token, { name: own.baseToken.name, symbol: own.baseToken.symbol });
    const info = pairs.find((p) => p.info)?.info;
    if (!info) sources.notes.push("DexScreener has no profile info (websites/socials) for this token.");
    for (const w of info?.websites ?? []) route(sources, w.url, "DexScreener profile");
    for (const s of info?.socials ?? []) route(sources, s.url, "DexScreener profile", s.type);
  } catch (e) {
    sources.notes.push(`DexScreener profile could not be read: ${(e as Error).message}`);
  }

  // Token metadata JSON (Metaplex uri): website / twitter / extensions.
  try {
    const mintData = await fetchMint(input.mint);
    const md = await fetchMetadata(input.mint, mintData);
    if (md?.name && !sources.token.name) sources.token.name = md.name;
    if (md?.symbol && !sources.token.symbol) sources.token.symbol = md.symbol;
    if (md?.uri) {
      const r = await safeFetch(ipfsToHttp(md.uri), { accept: "application/json" });
      if (r.ok) {
        const j = JSON.parse(r.body) as Record<string, unknown> & { extensions?: Record<string, unknown> };
        const ext = (j.extensions ?? {}) as Record<string, unknown>;
        for (const v of [j.website, j.external_url, ext.website]) route(sources, v, "token metadata");
        for (const k of ["twitter", "telegram", "discord"]) {
          route(sources, j[k], "token metadata", k);
          route(sources, ext[k], "token metadata", k);
        }
        for (const v of [j.github, ext.github]) route(sources, v, "token metadata");
      } else {
        sources.notes.push(`Token metadata JSON could not be read (${r.message}).`);
      }
    }
  } catch (e) {
    sources.notes.push(`Token metadata could not be read: ${describeError(e)}`);
  }

  return sources;
}
