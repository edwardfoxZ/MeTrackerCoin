import { hasHighRisk } from "./risk";
import type { Token } from "./types";

/** Slider stops. The last stop means "no upper limit". */
export const MARKET_CAP_STEPS = [0, 1e4, 5e4, 1e5, 2.5e5, 5e5, 1e6, 5e6, 1e7, 5e7, 1e8, 5e8, 1e9];
export const LIQUIDITY_STEPS = [0, 1e3, 5e3, 1e4, 2.5e4, 5e4, 1e5, 2.5e5, 5e5];
export const VOLUME_STEPS = [0, 1e3, 1e4, 5e4, 1e5, 5e5, 1e6, 5e6, 1e7, 5e7, 1e8];

/** [lowIndex, highIndex] into a steps array. */
export type Range = [number, number];

export type AgeFilter = "any" | "1d" | "7d" | "30d" | "180d" | "older";
export type ChangeFilter = "any" | "gainers" | "losers" | "movers";
export type SortKey = "popularity" | "volume" | "marketCap" | "liquidity" | "change" | "newest";

export interface Filters {
  marketCap: Range;
  liquidity: Range;
  volume: Range;
  age: AgeFilter;
  chain: string;
  change: ChangeFilter;
  hideHighRisk: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  marketCap: [0, MARKET_CAP_STEPS.length - 1],
  liquidity: [0, LIQUIDITY_STEPS.length - 1],
  volume: [0, VOLUME_STEPS.length - 1],
  age: "any",
  chain: "all",
  change: "any",
  hideHighRisk: false,
};

const DAY = 86_400_000;
const AGE_LIMITS: Record<Exclude<AgeFilter, "any" | "older">, number> = { "1d": DAY, "7d": 7 * DAY, "30d": 30 * DAY, "180d": 180 * DAY };

function inRange(value: number | null, [lo, hi]: Range, steps: number[]): boolean {
  const last = steps.length - 1;
  if (lo === 0 && hi === last) return true;
  // An unknown value cannot satisfy an active constraint.
  if (value == null) return false;
  return value >= steps[lo]! && (hi === last || value <= steps[hi]!);
}

export function matchesFilters(token: Token, f: Filters, now = Date.now()): boolean {
  if (f.chain !== "all" && token.chainId !== f.chain) return false;
  if (!inRange(token.marketCap, f.marketCap, MARKET_CAP_STEPS)) return false;
  if (!inRange(token.liquidityUsd, f.liquidity, LIQUIDITY_STEPS)) return false;
  if (!inRange(token.volume24h, f.volume, VOLUME_STEPS)) return false;
  if (f.age !== "any") {
    if (!token.pairCreatedAt) return false;
    const age = now - token.pairCreatedAt;
    if (f.age === "older" ? age <= 180 * DAY : age > AGE_LIMITS[f.age]) return false;
  }
  if (f.change !== "any") {
    const c = token.priceChange.h24;
    if (c == null) return false;
    if (f.change === "gainers" && c <= 0) return false;
    if (f.change === "losers" && c >= 0) return false;
    if (f.change === "movers" && Math.abs(c) < 20) return false;
  }
  return !(f.hideHighRisk && hasHighRisk(token, now));
}

export function countActiveFilters(f: Filters): number {
  return (Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]).filter(
    (k) => JSON.stringify(f[k]) !== JSON.stringify(DEFAULT_FILTERS[k]),
  ).length;
}

/** "popularity" keeps the order the data source returned. */
export function sortTokens(tokens: Token[], key: SortKey): Token[] {
  if (key === "popularity") return tokens;
  const value: Record<Exclude<SortKey, "popularity">, (t: Token) => number | null> = {
    volume: (t) => t.volume24h,
    marketCap: (t) => t.marketCap,
    liquidity: (t) => t.liquidityUsd,
    change: (t) => t.priceChange.h24,
    newest: (t) => t.pairCreatedAt,
  };
  const get = value[key];
  return [...tokens].sort((a, b) => (get(b) ?? -Infinity) - (get(a) ?? -Infinity));
}
