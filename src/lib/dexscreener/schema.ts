/** Raw DexScreener shapes. Every field is treated as possibly missing. */
export interface DexPair {
  chainId?: string;
  dexId?: string;
  url?: string;
  pairAddress?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { address?: string; name?: string; symbol?: string };
  priceUsd?: string | null;
  txns?: Record<string, { buys?: number; sells?: number } | undefined>;
  volume?: Record<string, number | undefined>;
  priceChange?: Record<string, number | undefined> | null;
  liquidity?: { usd?: number | null } | null;
  fdv?: number | null;
  marketCap?: number | null;
  pairCreatedAt?: number | null;
  info?: {
    imageUrl?: string | null;
    websites?: { url?: string }[] | null;
    socials?: { platform?: string; type?: string; url?: string; handle?: string }[] | null;
  };
  boosts?: { active?: number };
}

/** Entry from /token-boosts/* and /token-profiles/* */
export interface DexTokenRef {
  chainId?: string;
  tokenAddress?: string;
}
