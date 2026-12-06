export type Role = "dev" | "holder" | "trader" | "pool";

export interface Holder {
  /** Wallet (owner) address. */
  address: string;
  /** Percent of supply, 0-100. */
  pct: number;
  /** Best-effort: looks like a liquidity pool or exchange account, so it is left out of concentration. */
  isPool: boolean;
  insider: boolean;
  tag: string | null;
}

export interface ProviderRisk {
  name: string;
  level: "danger" | "warn" | "info";
  description: string;
}

export interface TokenIntel {
  chainId: string;
  address: string;
  /** Where the holder and risk data came from; null when the chain is not covered. */
  provider: "rugcheck" | "goplus" | null;
  available: boolean;
  reason?: string;
  holders: Holder[];
  totalHolders: number | null;
  dev: { address: string; holdPct: number | null } | null;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  ownerRenounced: boolean | null;
  honeypot: boolean | null;
  rugged: boolean | null;
  insiderWallets: number | null;
  buyTaxPct: number | null;
  sellTaxPct: number | null;
  risks: ProviderRisk[];
  fetchedAt: number;
}

export interface TraderRow {
  address: string;
  trades: number;
  buys: number;
  sells: number;
  boughtUsd: number;
  soldUsd: number;
  /** Profit on tokens bought and sold inside the sample, average-cost basis. */
  realizedUsd: number;
  /** Value of what is still held (from the sample) at the latest price, minus its cost. */
  unrealizedUsd: number;
  totalPnlUsd: number;
  /** Tokens sold that were bought before the sample, so their cost is unknown. */
  unmatchedSellUsd: number;
  lastTradeAt: number;
}

export interface TradersResponse {
  traders: TraderRow[];
  sample: { trades: number; from: number | null; to: number | null; wallets: number };
  latestPriceUsd: number | null;
}

export interface WalletEdge {
  from: string;
  to: string;
  kind: "sol" | "token";
  amount: number;
  count: number;
  lastAt: number | null;
}

export interface WalletRoutesResponse {
  wallet: string;
  edges: WalletEdge[];
  scanned: number;
  failed: number;
}

export interface CredibilityFactor {
  id: string;
  label: string;
  /** Points earned, or null when the data is not available. */
  points: number | null;
  max: number;
  note: string;
}

export interface Credibility {
  /** 0-100 over the factors that have data, or null if coverage is too low. */
  score: number | null;
  /** Share of the total weight that had data, 0-1. */
  coverage: number;
  verdict: "Credible-looking" | "Mixed" | "Weak" | "Unrated";
  factors: CredibilityFactor[];
  capped: string | null;
}
