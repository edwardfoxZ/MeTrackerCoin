import "server-only";

export class IntelError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "IntelError";
  }
}

const cache = new Map<string, { expires: number; value: Promise<unknown> }>();
const MAX_ENTRIES = 400;

/** Cached, de-duplicated JSON request with a timeout. Failures are never cached. */
export function cachedJson<T>(
  key: string,
  url: string,
  { ttl, init, timeout = 9_000 }: { ttl: number; init?: RequestInit; timeout?: number },
): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;

  const value = (async () => {
    let res: Response;
    try {
      res = await fetch(url, { cache: "no-store", ...init, signal: AbortSignal.timeout(timeout) });
    } catch {
      throw new IntelError("A data provider could not be reached.");
    }
    if (res.status === 429) throw new IntelError("A data provider is rate limiting requests. Try again shortly.", 429);
    if (!res.ok) throw new IntelError(`A data provider returned HTTP ${res.status}.`, res.status);
    try {
      return (await res.json()) as unknown;
    } catch {
      throw new IntelError("A data provider sent an unreadable response.");
    }
  })();

  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, { expires: Date.now() + ttl, value });
  value.catch(() => cache.delete(key));
  return value as Promise<T>;
}

/** Minimal per-process limiter for routes that cost money or hit slow providers. */
const buckets = new Map<string, number[]>();
export function rateLimit(id: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(id) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    buckets.set(id, hits);
    return false;
  }
  hits.push(now);
  buckets.set(id, hits);
  if (buckets.size > 5_000) buckets.delete(buckets.keys().next().value!);
  return true;
}

export const clientId = (request: Request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";

export const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Uncached JSON POST with a timeout, for calls that cost money. */
export async function postJson<T>(url: string, headers: Record<string, string>, body: unknown, timeout = 45_000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", cache: "no-store", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  } catch {
    throw new IntelError("The AI service could not be reached.");
  }
  if (res.status === 429) throw new IntelError("The AI service is rate limiting requests.", 429);
  if (!res.ok) throw new IntelError(`The AI service returned HTTP ${res.status}. Check ANTHROPIC_API_KEY and ANTHROPIC_MODEL.`);
  return (await res.json()) as T;
}
