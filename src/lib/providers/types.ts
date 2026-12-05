import type { Match, Token } from "../types";

/** Where token market data comes from. */
export interface MarketDataProvider {
  discover(): Promise<{ tokens: Token[]; partial: boolean }>;
  search(query: string): Promise<Token[]>;
  getToken(chainId: string, address: string): Promise<Token | null>;
}

/** Ranks the "Top matches by AI" carousel. */
export interface MatchEngine {
  readonly name: string;
  getMatches(tokens: Token[]): Promise<Match[]>;
}

/**
 * Optional extra intelligence (smart money, trenches, holder risk).
 * A provider returns only the fields it can actually supply.
 */
export interface SignalProvider {
  readonly name: string;
  enrich(tokens: Token[]): Promise<Token[]>;
}
