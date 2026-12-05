import "server-only";
import { rankMatches } from "../ranking";
import type { DataSource } from "../types";
import { dexScreenerProvider } from "./dexscreener";
import { mockProvider } from "./mock";
import type { MarketDataProvider, MatchEngine, SignalProvider } from "./types";

const heuristicEngine: MatchEngine = {
  name: "heuristic",
  async getMatches(tokens) {
    return rankMatches(tokens);
  },
};

export function getProviders(forceDemo = false): {
  market: MarketDataProvider;
  matchEngine: MatchEngine;
  signals: SignalProvider | null;
  source: DataSource;
} {
  const demo = forceDemo || process.env.DATA_MODE === "mock";
  return {
    market: demo ? mockProvider : dexScreenerProvider,
    matchEngine: heuristicEngine,
    signals: null,
    source: demo ? "mock" : "dexscreener",
  };
}
