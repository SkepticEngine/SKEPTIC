/** What the X bot remembers between runs. Postgres for the real bot, memory for dry runs and tests. */
import { and, count, eq, gte, ne } from "drizzle-orm";
import { db, schema } from "../db";

export type ReplyKind = "scan" | "no_ca" | "not_a_token" | "limit" | "unavailable" | "verify" | "verify_limit" | "verify_busy";
export type ReplyClaim = { postId: string; authorId: string; kind: ReplyKind; mint: string | null };
export type CountFilter = { since: Date; authorId?: string; kind?: ReplyKind };

export interface BotStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  /** True when this mention already has a reply, or one was being sent. */
  answered(postId: string): Promise<boolean>;
  /** Reserves the mention before posting. False when it was already taken. */
  claim(c: ReplyClaim): Promise<boolean>;
  /** Undoes a claim when the reply was certainly not posted and may be tried again. */
  unclaim(postId: string): Promise<void>;
  finish(postId: string, result: { status: "posted"; replyId: string } | { status: "failed" }): Promise<void>;
  /** Replies sent (or being sent); failed ones do not count. */
  countReplies(f: CountFilter): Promise<number>;
}

export function postgresStore(database: ReturnType<typeof db> = db()): BotStore {
  const s = schema.xBotState;
  const t = schema.xBotReplies;
  return {
    async get(key) {
      const [row] = await database.select({ value: s.value }).from(s).where(eq(s.key, key));
      return row?.value ?? null;
    },
    async set(key, value) {
      const updatedAt = new Date();
      await database.insert(s).values({ key, value, updatedAt }).onConflictDoUpdate({ target: s.key, set: { value, updatedAt } });
    },
    async answered(postId) {
      return (await database.select({ id: t.postId }).from(t).where(eq(t.postId, postId))).length > 0;
    },
    async claim(c) {
      return (await database.insert(t).values(c).onConflictDoNothing().returning({ id: t.postId })).length > 0;
    },
    async unclaim(postId) {
      await database.delete(t).where(and(eq(t.postId, postId), eq(t.status, "sending")));
    },
    async finish(postId, result) {
      await database.update(t).set(result).where(eq(t.postId, postId));
    },
    async countReplies({ since, authorId, kind }) {
      const [{ n }] = await database
        .select({ n: count() })
        .from(t)
        .where(
          and(gte(t.createdAt, since), ne(t.status, "failed"), authorId ? eq(t.authorId, authorId) : undefined, kind ? eq(t.kind, kind) : undefined),
        );
      return n;
    },
  };
}

export function memoryStore(): BotStore {
  const state = new Map<string, string>();
  const replies = new Map<string, ReplyClaim & { status: string; at: Date }>();
  return {
    get: async (key) => state.get(key) ?? null,
    set: async (key, value) => void state.set(key, value),
    answered: async (postId) => replies.has(postId),
    async claim(c) {
      if (replies.has(c.postId)) return false;
      replies.set(c.postId, { ...c, status: "sending", at: new Date() });
      return true;
    },
    unclaim: async (postId) => void replies.delete(postId),
    async finish(postId, result) {
      const row = replies.get(postId);
      if (row) row.status = result.status;
    },
    countReplies: async ({ since, authorId, kind }) =>
      [...replies.values()].filter(
        (r) => r.at >= since && r.status !== "failed" && (!authorId || r.authorId === authorId) && (!kind || r.kind === kind),
      ).length,
  };
}
