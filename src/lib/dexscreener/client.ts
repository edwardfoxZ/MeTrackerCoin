import "server-only";
import type { DexPair, DexTokenRef } from "./schema";

const BASE = () => (process.env.DEXSCREENER_BASE_URL || "https://api.dexscreener.com").replace(/\/$/, "");

export class UpstreamError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "UpstreamError";
  }
}

const cache = new Map<string, { expires: number; value: Promise<unknown> }>();
const MAX_ENTRIES = 300;

/** Short in-memory cache that also de-duplicates concurrent requests, to stay within rate limits. */
function getJson<T>(path: string, ttlMs: number): Promise<T> {
  const url = `${BASE()}${path}`;
  const hit = cache.get(url);
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;

  const value = (async () => {
    let res: Response;
    try {
      res = await fetch(url, { cache: "no-store", headers: { accept: "application/json" }, signal: AbortSignal.timeout(8_000) });
    } catch {
      throw new UpstreamError("Could not reach DexScreener.");
    }
    if (res.status === 429) throw new UpstreamError("DexScreener rate limit reached. Try again in a minute.", 429);
    if (!res.ok) throw new UpstreamError(`DexScreener returned HTTP ${res.status}.`, res.status);
    try {
      return (await res.json()) as unknown;
    } catch {
      throw new UpstreamError("DexScreener sent a response that was not JSON.");
    }
  })();

  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(url, { expires: Date.now() + ttlMs, value });
  value.catch(() => cache.delete(url));
  return value as Promise<T>;
}

const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export async function searchPairs(query: string): Promise<DexPair[]> {
  const data = await getJson<{ pairs?: unknown }>(`/latest/dex/search?q=${encodeURIComponent(query)}`, 20_000);
  return asArray<DexPair>(data?.pairs);
}

export async function pairsForToken(address: string): Promise<DexPair[]> {
  const data = await getJson<{ pairs?: unknown }>(`/latest/dex/tokens/${encodeURIComponent(address)}`, 15_000);
  return asArray<DexPair>(data?.pairs);
}

/** Batch lookup, max 30 addresses per call. */
export async function pairsForTokens(chainId: string, addresses: string[]): Promise<DexPair[]> {
  const path = `/tokens/v1/${encodeURIComponent(chainId)}/${addresses.map(encodeURIComponent).join(",")}`;
  return asArray<DexPair>(await getJson<unknown>(path, 30_000));
}

export const topBoosts = async () => asArray<DexTokenRef>(await getJson("/token-boosts/top/v1", 60_000));
export const latestBoosts = async () => asArray<DexTokenRef>(await getJson("/token-boosts/latest/v1", 60_000));
export const latestProfiles = async () => asArray<DexTokenRef>(await getJson("/token-profiles/latest/v1", 60_000));

export const latestCommunityTakeovers = async () => asArray<DexTokenRef>(await getJson("/community-takeovers/latest/v1", 60_000));
