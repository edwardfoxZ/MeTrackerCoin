import "server-only";
import { latestBoosts, latestCommunityTakeovers, latestProfiles, pairsForToken, pairsForTokens, searchPairs, topBoosts } from "../dexscreener/client";
import { pairsToTokens } from "../dexscreener/normalize";
import type { DexPair, DexTokenRef } from "../dexscreener/schema";
import { SEED_KEYS, SEED_TOKENS, tokenKey } from "../seeds";
import { gmgnTokenRefs } from "./gmgn";
import type { Token } from "../types";
import type { MarketDataProvider } from "./types";

const MAX_PER_CHAIN = 120;
const BATCH_SIZE = 30;

/**
 * The public API has no "trending" endpoint. Discovery combines:
 * pinned long-running memes + recently profiled tokens + boosted (paid) tokens.
 */
async function discover(): Promise<{ tokens: Token[]; partial: boolean }> {
  const feeds = await Promise.allSettled([gmgnTokenRefs(), topBoosts(), latestBoosts(), latestProfiles(), latestCommunityTakeovers()]);
  const refs: DexTokenRef[] = [
    ...SEED_TOKENS.map((s) => ({ chainId: s.chainId, tokenAddress: s.address })),
    ...(feeds[0].status === "fulfilled" ? feeds[0].value : []),
    ...feeds.slice(1).flatMap((f) => (f.status === "fulfilled" ? f.value : [])),
  ];

  const byChain = new Map<string, Map<string, string>>();
  for (const { chainId, tokenAddress } of refs) {
    if (!chainId || !tokenAddress) continue;
    const set = byChain.get(chainId) ?? new Map<string, string>();
    if (set.size < MAX_PER_CHAIN) set.set(tokenKey(chainId, tokenAddress), tokenAddress);
    byChain.set(chainId, set);
  }

  const batches = await Promise.allSettled(
    [...byChain.entries()].flatMap(([chain, set]) => {
      const addresses = [...set.values()];
      const chunks: string[][] = [];
      for (let i = 0; i < addresses.length; i += BATCH_SIZE) chunks.push(addresses.slice(i, i + BATCH_SIZE));
      return chunks.map((chunk) => pairsForTokens(chain, chunk));
    }),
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
