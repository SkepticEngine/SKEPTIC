/**
 * Read the chain and address out of a link people paste: a DexScreener page or a block
 * explorer's token or address page. Anything else gives null.
 */
import { CHAINS, type ChainId } from "./chains.ts";
import { parseAddress } from "./address.ts";

export type TokenLink = {
  chain: ChainId;
  /** The address in the link. On DexScreener it may be a pair or pool, not the token itself. */
  id: string;
  via: "dexscreener" | "explorer";
};

const ALL = Object.values(CHAINS);

function toUrl(raw: string): URL | null {
  const s = raw.trim();
  try {
    return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
}

export function parseTokenLink(raw: string): TokenLink | null {
  const url = toUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.split("/").filter(Boolean);

  if (host === "dexscreener.com") {
    const chain = ALL.find((c) => c.dexscreener === path[0]?.toLowerCase());
    const id = path[1] ?? "";
    if (!chain) return null;
    if (chain.id === "solana") return parseAddress(id)?.kind === "solana" ? { chain: "solana", id, via: "dexscreener" } : null;
    // an EVM pair is 40 hex characters; a Uniswap v4 pool id is 64
    return /^0x[0-9a-fA-F]{40}([0-9a-fA-F]{24})?$/.test(id) ? { chain: chain.id, id: id.toLowerCase(), via: "dexscreener" } : null;
  }

  const chain = ALL.find((c) => c.explorer.hosts.includes(host));
  if (!chain) return null;
  // explorers served from IPFS put the route after "#"
  const route = `${url.pathname} ${url.hash.replace(/^#/, "")}`;
  if (chain.id === "solana") {
    const m = /\/(?:token|address|account)\/([1-9A-HJ-NP-Za-km-z]{32,44})(?![1-9A-HJ-NP-Za-km-z])/.exec(route);
    return m && parseAddress(m[1])?.kind === "solana" ? { chain: "solana", id: m[1], via: "explorer" } : null;
  }
  const m = /\/(?:token|address)\/(0x[0-9a-fA-F]{40})(?![0-9a-fA-F])/.exec(route);
  return m ? { chain: chain.id, id: m[1].toLowerCase(), via: "explorer" } : null;
}
