import { tokenKey } from "../seeds";
import type { Token } from "../types";
import type { MarketDataProvider } from "./types";

const DAY = 86_400_000;

type Row = [symbol: string, name: string, chain: string, price: number, change: number, mcap: number, liq: number, vol: number, ageDays: number, topPct?: number];

// Invented figures for offline development. The UI labels them as demo data.
const ROWS: Row[] = [
  ["PEPE", "Pepe", "ethereum", 0.0000123, 8.7, 5.1e9, 8.9e7, 6.2e8, 400],
  ["WIF", "dogwifhat", "solana", 0.7321, 15.2, 7.3e8, 3.12e7, 2.4e8, 240],
  ["BONK", "Bonk", "solana", 0.000028, 9.3, 2.1e9, 1.2e7, 1.8e8, 700],
  ["MEW", "cat in a dogs world", "solana", 0.0048, 11.9, 4.2e8, 1.76e7, 5.4e7, 270],
  ["FLOKI", "FLOKI", "ethereum", 0.000134, 6.1, 1.3e9, 3.1e6, 9.1e7, 900],
  ["SPX", "SPX6900", "ethereum", 0.9123, 10.7, 8.5e8, 9.8e6, 3.3e7, 180],
  ["POPCAT", "Popcat", "solana", 0.412, -4.2, 4.0e8, 8.1e6, 2.9e7, 500],
  ["BRETT", "Brett", "base", 0.0481, -2.6, 4.8e8, 5.5e6, 1.4e7, 600],
  ["NEONCAT", "Demo Neon Cat", "solana", 0.00091, 64.0, 9.1e5, 4.2e4, 1.3e6, 3],
  ["RUGME", "Demo Risky Token", "bsc", 0.0000042, 340, 4.2e5, 6.1e3, 2.2e5, 0.2, 72],
  ["FROGGO", "Demo Froggo", "base", 0.0027, -58, 2.7e6, 3.8e4, 7.4e5, 12, 34],
  ["MOONPUP", "Demo Moon Pup", "solana", 0.018, 22.4, 1.8e7, 9.5e5, 6.6e6, 45],
];

export function mockTokens(now = Date.now()): Token[] {
  return ROWS.map(([symbol, name, chainId, price, change, marketCap, liq, vol, ageDays, topPct]) => {
    const address = `demo-${symbol.toLowerCase()}`;
    return {
      id: `${chainId}:${address}`,
      chainId,
      address,
      pairAddress: address,
      dexId: "demo",
      name,
      symbol,
      logoUrl: null,
      priceUsd: price,
      priceChange: { m5: change / 40, h1: change / 9, h6: change / 2.2, h24: change },
      marketCap,
      fdv: marketCap,
      liquidityUsd: liq,
      volume24h: vol,
      buys24h: 1200,
      sells24h: change < 0 ? 2600 : 900,
      pairCreatedAt: now - ageDays * DAY,
      url: "https://dexscreener.com",
      websites: [],
      socials: [],
      boosts: 0,
      curated: ageDays >= 180,
      topHolderPct: topPct ?? null,
    };
  });
}

export const mockProvider: MarketDataProvider = {
  async discover() {
    return { tokens: mockTokens(), partial: false };
  },
  async search(query) {
    const q = query.toLowerCase();
    return mockTokens().filter((t) => [t.symbol, t.name, t.address].some((v) => v.toLowerCase().includes(q)));
  },
  async getToken(chainId, address) {
    return mockTokens().find((t) => tokenKey(t.chainId, t.address) === tokenKey(chainId, address)) ?? null;
  },
};
