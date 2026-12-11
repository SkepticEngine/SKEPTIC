/**
 * SKEPTIC DISCOVER (v1): live research feed of recently detected Solana tokens.
 *
 *   const feed = await getDiscoverFeed({ limit: 30 });
 *
 * See sources.ts for where tokens come from and its limits, feed.ts for the
 * Helius credit cost of a refresh.
 */
export { getDiscoverFeed, DEFAULT_LIMIT, MAX_LIMIT } from "./feed";
export type * from "./types";
