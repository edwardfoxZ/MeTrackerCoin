interface CacheEntry {
  expiresAt: number;
  promise: Promise<unknown>;
}

/** Small LRU-style in-memory cache with in-flight request de-duplication. */
export class AsyncTtlCache {
  private readonly entries = new Map<string, CacheEntry>();

  constructor(private readonly maxEntries = 500) {}

  get<T>(key: string, ttlMs: number, load: () => Promise<T> | T): Promise<T> {
    const now = Date.now();
    const hit = this.entries.get(key);
    if (hit && hit.expiresAt > now) {
      // Refresh insertion order so the oldest/least recently used entry is evicted first.
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.promise as Promise<T>;
    }
    if (hit) this.entries.delete(key);

    const promise = Promise.resolve().then(load);
    const entry: CacheEntry = { expiresAt: now + Math.max(0, ttlMs), promise };
    this.entries.set(key, entry);
    promise.catch(() => {
      if (this.entries.get(key) === entry) this.entries.delete(key);
    });

    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    return promise;
  }

  clear() {
    this.entries.clear();
  }

  get size() {
    return this.entries.size;
  }
}
