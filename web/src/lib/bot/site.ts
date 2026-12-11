/**
 * A project website sent to a bot: first look for its token's CA (findTokensOnSite, shared
 * with Investigate on the website: the page itself, then DexScreener profiles), and
 * Investigate that. A token that only shares the site's name is never checked on its own.
 * When no token is found, or the site cannot be read, it becomes a Verify.
 */
import type { SiteLookup, SiteToken } from "../investigate/from-website";

export type FindSite = (url: string) => Promise<SiteLookup>;

/** Found on the page or through a DexScreener profile listing the site: safe to check right away. */
export const isStrong = (t: Pick<SiteToken, "via">) => t.via !== "name";

/** Where the CA came from. `where` is the host on Telegram, words on X (a domain would become a link). */
export function sourceLine(where: string, t: Pick<SiteToken, "linkedBack" | "via">): string {
  if (t.via === "url") return `CA read from the ${where} link.`;
  if (t.via === "profile") return `Found through the token's DexScreener profile, which lists ${where}.`;
  if (t.via === "name") return `Only the token's name matches ${where}; that does not prove it is theirs.`;
  const profile =
    t.linkedBack === true
      ? "the token's profile lists this site"
      : t.linkedBack === false
        ? "the token's profile lists other websites, not this one"
        : "the token's profile lists no website";
  return `CA found on ${where}; ${profile}.`;
}

export const othersLine = (n: number) => `${n} more token${n === 1 ? "" : "s"} found on that site.`;

/** The line over the buttons when only tokens with the site's name were found. */
export const NAME_ONLY = "Only the token's name matches this site; that does not prove it is theirs.";

/**
 * The sentence about a matching token on another chain ("A token named … is on Elysium …
 * SKEPTIC investigates Solana tokens only."), or null. It names no domain, so X can use it.
 */
export function otherChainSentence(lookup: SiteLookup | null): string | null {
  if (!lookup || lookup.ok || !lookup.others?.length) return null;
  const at = lookup.message.indexOf("A token named");
  return at >= 0 ? lookup.message.slice(at) : null;
}

/** Button text for a token found on a site. */
export const tokenButton = (t: Pick<SiteToken, "symbol" | "mint">) =>
  t.symbol ? `$${[...t.symbol.normalize("NFKC").replace(/[^\p{L}\p{N}_-]/gu, "")].slice(0, 16).join("")}` : `${t.mint.slice(0, 4)}…${t.mint.slice(-4)}`;
