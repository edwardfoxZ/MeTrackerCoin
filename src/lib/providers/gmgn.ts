import "server-only";
import type { MatchEngine, SignalProvider } from "./types";

/**
 * GMGN integration point. Intentionally not implemented: no GMGN calls are made today.
 *
 * To implement, return objects here instead of null:
 *   - MatchEngine.getMatches: rank using GMGN trending / smart-money data
 *   - SignalProvider.enrich:  set token.topHolderPct (lights up the "Concentrated" badge)
 *
 * Keep GMGN_API_KEY on the server. Do not add trading keys to this app.
 */
export function createGmgnProviders(apiKey = process.env.GMGN_API_KEY): {
  matchEngine: MatchEngine | null;
  signals: SignalProvider | null;
} {
  void apiKey;
  return { matchEngine: null, signals: null };
}
