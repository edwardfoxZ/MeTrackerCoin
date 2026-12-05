import "server-only";
import { rankMatches } from "../ranking";
import type { DataSource } from "../types";
import { dexScreenerProvider } from "./dexscreener";
import { createGmgnProviders } from "./gmgn";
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
  const gmgn = demo ? { matchEngine: null, signals: null } : createGmgnProviders();
  return {
    market: demo ? mockProvider : dexScreenerProvider,
    matchEngine: gmgn.matchEngine ?? heuristicEngine,
    signals: gmgn.signals,
    source: demo ? "mock" : "dexscreener",
  };
}
