/** The three X API v2 calls the bot makes: who am I, read my mentions, post a reply. */
import type { Mention, Post } from "./find-mint";
import { XError, xError } from "./x-error";

const API = "https://api.x.com/2";
/** X returns at most 800 mentions in total. */
const MAX_PAGES = 8;

type Entities = { urls?: { expanded_url?: string | null; unwound_url?: string | null }[] | null };
type ApiPost = {
  id: string;
  author_id?: string;
  text?: string;
  entities?: Entities;
  note_post?: { text: string; entities?: Entities };
  referenced_posts?: { type: string; id: string }[];
};
type MentionsPage = { data?: ApiPost[]; includes?: { posts?: ApiPost[] }; meta?: { next_token?: string } };

export type XAccount = { id: string; username: string };
export type MentionsFrom = { sinceId: string } | { startTime: string };

function toPost(p: ApiPost): Post {
  if (!p.author_id) throw new XError("X returned a post without its author");
  const urls = [...(p.entities?.urls ?? []), ...(p.note_post?.entities?.urls ?? [])]
    .flatMap((u) => [u.expanded_url, u.unwound_url])
    .filter((u): u is string => !!u);
  return { id: p.id, authorId: p.author_id, text: p.note_post?.text ?? p.text ?? "", urls: [...new Set(urls)] };
}

/** One page of mentions with the post each one replies to, or else quotes. */
export function readMentions(page: MentionsPage): Mention[] {
  const others = new Map((page.includes?.posts ?? []).map((p) => [p.id, p]));
  return (page.data ?? []).map((p) => {
    const ref = p.referenced_posts?.find((r) => r.type === "replied_to") ?? p.referenced_posts?.find((r) => r.type === "quoted");
    const parent = ref && others.get(ref.id);
    return { post: toPost(p), parent: parent ? toPost(parent) : null };
  });
}

export function xClient(token: () => Promise<string>) {
  async function get<T>(path: string, params: Record<string, string>): Promise<T> {
    const res = await fetch(`${API}${path}?${new URLSearchParams(params)}`, {
      headers: { authorization: `Bearer ${await token()}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw await xError("Read", res);
    return (await res.json()) as T;
  }

  return {
    async me(): Promise<XAccount> {
      const body = await get<{ data: XAccount }>("/users/me", {});
      return { id: body.data.id, username: body.data.username };
    },

    /** New mentions, oldest first. */
    async mentions(userId: string, from: MentionsFrom): Promise<Mention[]> {
      const out: Mention[] = [];
      let next: string | undefined;
      for (let i = 0; i < MAX_PAGES; i++) {
        const page = await get<MentionsPage>(`/users/${userId}/mentions`, {
          max_results: "100",
          "post.fields": "entities,note_post",
          expansions: "author_id,referenced_posts",
          ...("sinceId" in from ? { since_id: from.sinceId } : { start_time: from.startTime }),
          ...(next ? { pagination_token: next } : {}),
        });
        out.push(...readMentions(page));
        next = page.meta?.next_token;
        if (!next) break;
      }
      return out.sort((a, b) => (BigInt(a.post.id) < BigInt(b.post.id) ? -1 : 1));
    },

    /** Posts the reply and returns its id. Not repeated on a timeout: it may have gone out. */
    async reply(text: string, toPostId: string): Promise<string> {
      const authorization = `Bearer ${await token()}`;
      let res: Response;
      try {
        res = await fetch(`${API}/tweets`, {
          method: "POST",
          headers: { authorization, "content-type": "application/json" },
          body: JSON.stringify({ text, reply: { in_reply_to_tweet_id: toPostId } }),
          signal: AbortSignal.timeout(30_000),
        });
      } catch (e) {
        throw new XError(`Reply: no answer from X (${(e as Error).name})`);
      }
      if (!res.ok) throw await xError("Reply", res);
      return ((await res.json()) as { data: { id: string } }).data.id;
    },
  };
}
