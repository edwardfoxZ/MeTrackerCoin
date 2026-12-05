export type Timeframe = "m5" | "h1" | "h6" | "h24";

/** The app's own token model. UI code never sees a provider's raw response. */
export interface Token {
  /** `${chainId}:${address}` */
  id: string;
  chainId: string;
  address: string;
  pairAddress: string;
  dexId: string;
  name: string;
  symbol: string;
  logoUrl: string | null;
  priceUsd: number | null;
  /** Percent change per window; null when the source does not report it. */
  priceChange: Record<Timeframe, number | null>;
  marketCap: number | null;
  fdv: number | null;
  /** Liquidity of the main pool, USD. */
  liquidityUsd: number | null;
  /** 24h volume of the main pool, USD. */
  volume24h: number | null;
  buys24h: number | null;
  sells24h: number | null;
  /** Creation time (ms) of the oldest known pool. */
  pairCreatedAt: number | null;
  url: string;
  websites: string[];
  socials: { platform: string; url: string }[];
  /** Paid DexScreener boosts. This is advertising, not a quality signal. */
  boosts: number;
  /** On this app's hand-maintained list of long-running memecoins. */
  curated: boolean;
  /** Share of supply held by top wallets, %. Only set by providers that have it. */
  topHolderPct?: number | null;
  /** GMGN on-chain risk metadata. Null means the provider did not report a value. */
  gmgnRisk?: {
    rugRatio: number | null;
    top10HolderPct: number | null;
    insiderPct: number | null;
    bundlerPct: number | null;
    devHoldPct: number | null;
    lockPct: number | null;
    buyTaxPct: number | null;
    sellTaxPct: number | null;
    mintAuthorityActive: boolean | null;
    freezeAuthorityActive: boolean | null;
    ownerRenounced: boolean | null;
    honeypot: boolean | null;
    washTrading: boolean | null;
    openSource: boolean | null;
    burnStatus: string | null;
    creatorStatus: string | null;
    sniperCount: number | null;
    smartMoneyCount: number | null;
  };
}

export interface Match {
  token: Token;
  score: number;
  reasons: string[];
}

export type DataSource = "dexscreener" | "mock";

export interface DiscoverResponse {
  tokens: Token[];
  matches: Match[];
  source: DataSource;
  /** Name of the engine that ranked `matches`. */
  matchEngine: string;
  updatedAt: number;
  /** True when some upstream calls failed and the list may be incomplete. */
  partial: boolean;
}

export interface SearchResponse {
  tokens: Token[];
  source: DataSource;
}

export interface TokenResponse {
  token: Token;
  source: DataSource;
}
