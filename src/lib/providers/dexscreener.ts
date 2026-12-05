import "server-only";
import { latestBoosts, latestProfiles, pairsForToken, pairsForTokens, searchPairs, topBoosts } from "../dexscreener/client";
import { pairsToTokens } from "../dexscreener/normalize";
import type { DexPair, DexTokenRef } from "../dexscreener/schema";
import { SEED_KEYS, SEED_TOKENS, tokenKey } from "../seeds";
import type { Token } from "../types";
import type { MarketDataProvider } from "./types";

const CHAINS = ["solana", "ethereum", "base", "bsc"];
const MAX_PER_CHAIN = 30;

/**
 * The public API has no "trending" endpoint. Discovery combines:
 * pinned long-running memes + recently profiled tokens + boosted (paid) tokens.
 */
async function discover(): Promise<{ tokens: Token[]; partial: boolean }> {
  const feeds = await Promise.allSettled([topBoosts(), latestBoosts(), latestProfiles()]);
  const refs: DexTokenRef[] = [
    ...SEED_TOKENS.map((s) => ({ chainId: s.chainId, tokenAddress: s.address })),
    ...feeds.flatMap((f) => (f.status === "fulfilled" ? f.value : [])),
  ];

  const byChain = new Map<string, Map<string, string>>();
  for (const { chainId, tokenAddress } of refs) {
    if (!chainId || !tokenAddress || !CHAINS.includes(chainId)) continue;
    const set = byChain.get(chainId) ?? new Map<string, string>();
    if (set.size < MAX_PER_CHAIN) set.set(tokenKey(chainId, tokenAddress), tokenAddress);
    byChain.set(chainId, set);
  }

  const batches = await Promise.allSettled(
    [...byChain.entries()].map(([chain, set]) => pairsForTokens(chain, [...set.values()])),
  );
  const pairs: DexPair[] = batches.flatMap((b) => (b.status === "fulfilled" ? b.value : []));
  const failure = batches.find((b) => b.status === "rejected");
  if (!pairs.length && failure?.status === "rejected") throw failure.reason;

  // Keep only tokens we asked for: a response can include pools where they are the quote side.
  const wanted = new Set([...byChain.values()].flatMap((m) => [...m.keys()]));
  const tokens = pairsToTokens(pairs, SEED_KEYS)
    .filter((t) => wanted.has(tokenKey(t.chainId, t.address)))
    .sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0));

  return { tokens, partial: [...feeds, ...batches].some((r) => r.status === "rejected") };
}

export const dexScreenerProvider: MarketDataProvider = {
  discover,
  async search(query) {
    return pairsToTokens(await searchPairs(query), SEED_KEYS)
      .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))
      .slice(0, 40);
  },
  async getToken(chainId, address) {
    const wanted = tokenKey(chainId, address);
    const tokens = pairsToTokens(await pairsForToken(address), SEED_KEYS);
    return tokens.find((t) => tokenKey(t.chainId, t.address) === wanted) ?? null;
  },
};
