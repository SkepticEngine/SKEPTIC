/**
 * The last DISCOVER feed per length, kept in Postgres (`discover_snapshots`).
 *
 * The feed cache lives in each server's memory, which a fresh or recycled server does
 * not have. Saving every built feed lets such a server answer at once with the last one
 * (labelled with when it was built) and build a fresh one in the background.
 */
import { desc, gte } from "drizzle-orm";
import { db, hasDatabase, schema } from "../db";
import type { DiscoverFeed } from "./types";

/** Saves a built feed. Never throws: a missing snapshot only means one slower request. */
export async function saveSnapshot(tokens: number, feed: DiscoverFeed): Promise<void> {
  if (!hasDatabase()) return;
  try {
    const t = schema.discoverSnapshots;
    const builtAt = new Date(feed.generatedAt);
    await db()
      .insert(t)
      .values({ tokens, feed, builtAt })
      .onConflictDoUpdate({ target: t.tokens, set: { feed, builtAt } });
  } catch (e) {
    console.error("discover snapshot not saved", e);
  }
}

/** The newest saved feed with at least `tokens` items, or null. */
export async function loadSnapshot(tokens: number): Promise<{ tokens: number; feed: DiscoverFeed; at: number } | null> {
  if (!hasDatabase()) return null;
  try {
    const t = schema.discoverSnapshots;
    const [row] = await db().select().from(t).where(gte(t.tokens, tokens)).orderBy(desc(t.builtAt)).limit(1);
    return row ? { tokens: row.tokens, feed: row.feed as DiscoverFeed, at: row.builtAt.getTime() } : null;
  } catch (e) {
    console.error("discover snapshot unreadable", e);
    return null;
  }
}
