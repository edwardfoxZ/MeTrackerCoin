export type Timeframe = "m5" | "h1" | "h6" | "h24";

/** The app's own token model. UI code never sees a provider's raw response. */
export interface TokenSecuritySignals {
  /** Providers that returned usable fields for this snapshot. These are not independent audits. */
  sources: ("goplus" | "rugcheck" | "gmgn")[];
  checkedAt: number;
  honeypot: boolean | null;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  ownerRenounced: boolean | null;
  blacklistFunction: boolean | null;
  transferPausable: boolean | null;
  proxy: boolean | null;
  verifiedSource: boolean | null;
  taxModifiable: boolean | null;
  limitsModifiable: boolean | null;
  buyTaxPct: number | null;
  sellTaxPct: number | null;
  top10HolderPct: number | null;
  devHoldPct: number | null;
  insiderPct: number | null;
  bundlerPct: number | null;
  /** Share of LP tokens reported locked; not proof of a trusted locker or a live lock. */
  lpLockedPct: number | null;
  /** True only when a provider explicitly indicates reported LP was not locked. */
  lpUnlocked: boolean | null;
  lpBurned: boolean | null;
  /** Address explicitly reported by a provider as a lock/custody contract; not registry-verified. */
  lpLockerAddress: string | null;
  /** Unix epoch milliseconds, only when a provider reports an unlock timestamp. */
  lpUnlockAt: number | null;
  rugged: boolean | null;
}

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
  /** Normalized, best-effort risk signals from GoPlus, RugCheck and/or GMGN. */
  securitySignals?: TokenSecuritySignals;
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

export interface FilterSummary {
  totalBefore: number;
  totalAfter: number;
  riskScan: {
    requested: boolean;
    /** Tokens matching non-security constraints before risk filtering. */
    candidates: number;
    /** Candidates passed through the bounded provider-lookup step for this response. */
    scanned: number;
    /** Tokens for which at least one risk provider returned usable data. */
    withProviderData: number;
    withoutProviderData: number;
    /** Candidates skipped after the configured scan cap. */
    notScanned: number;
    limit: number;
  };
}

export interface DiscoverResponse {
  tokens: Token[];
  matches: Match[];
  filtering?: FilterSummary;
  /** Chain choices from the unfiltered market snapshot, so filters never hide other chain options. */
  availableChains?: string[];
  source: DataSource;
  /** Name of the engine that ranked `matches`. */
  matchEngine: string;
  updatedAt: number;
  /** True when some upstream calls failed and the list may be incomplete. */
  partial: boolean;
}

export interface SearchResponse {
  tokens: Token[];
  filtering?: FilterSummary;
  source: DataSource;
}

export interface TokenResponse {
  token: Token;
  source: DataSource;
}
