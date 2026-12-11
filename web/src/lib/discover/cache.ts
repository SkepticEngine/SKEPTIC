/**
 * Tiny in-memory TTL cache with in-flight de-duplication.
 * Per server process only: on serverless each instance has its own copy and a
 * cold start begins empty. Swap for Redis when it lands; the interface is the same.
 */
type Entry<T> = { value: T; expires: number };

export class TtlCache<T> {
  private store = new Map<string, Entry<T>>();
  private pending = new Map<string, Promise<T>>();

  constructor(
    private ttlMs: number,
    private maxEntries = 2_000,
  ) {}

  get(key: string): T | undefined {
    const e = this.store.get(key);
    if (!e) return undefined;
    if (e.expires < Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return e.value;
  }

  set(key: string, value: T, ttlMs = this.ttlMs): void {
    if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { value, expires: Date.now() + ttlMs });
  }

  /** Returns the cached value, or runs `load` once even if many callers ask at the same time. */
  async getOrLoad(key: string, load: () => Promise<T>, ttlMs?: number | ((v: T) => number)): Promise<{ value: T; hit: boolean }> {
    const cached = this.get(key);
    if (cached !== undefined) return { value: cached, hit: true };
    const inflight = this.pending.get(key);
    if (inflight) return { value: await inflight, hit: true };

    const p = load();
    this.pending.set(key, p);
    try {
      const value = await p;
      this.set(key, value, typeof ttlMs === "function" ? ttlMs(value) : ttlMs);
      return { value, hit: false };
    } finally {
      this.pending.delete(key);
    }
  }
}

/** Runs `fn` over `items` with at most `limit` in flight. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
