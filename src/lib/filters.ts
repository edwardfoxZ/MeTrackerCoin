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

export interface NumericRange {
  min: number | null;
  max: number | null;
}

/** Transport-neutral version of the UI filters, expressed in USD rather than slider indexes. */
export interface FilterCriteria {
  marketCap: NumericRange;
  liquidity: NumericRange;
  volume: NumericRange;
  age: AgeFilter;
  chain: string;
  change: ChangeFilter;
  hideHighRisk: boolean;
}

export class FilterQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FilterQueryError";
  }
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
const AGE_VALUES = new Set<AgeFilter>(["any", "1d", "7d", "30d", "180d", "older"]);
const CHANGE_VALUES = new Set<ChangeFilter>(["any", "gainers", "losers", "movers"]);
const QUERY_KEYS = new Set([
  "minMarketCapUsd", "maxMarketCapUsd",
  "minLiquidityUsd", "maxLiquidityUsd",
  "minVolume24hUsd", "maxVolume24hUsd",
  "age", "chain", "change", "hideHighRisk",
]);

function clampIndex(index: number, steps: number[]) {
  return Math.max(0, Math.min(steps.length - 1, Math.trunc(index)));
}

function rangeFromSteps(range: Range, steps: number[]): NumericRange {
  const low = clampIndex(range[0], steps);
  const high = clampIndex(range[1], steps);
  return {
    min: low === 0 ? null : steps[low]!,
    max: high === steps.length - 1 ? null : steps[high]!,
  };
}

export function criteriaFromFilters(filters: Filters): FilterCriteria {
  return {
    marketCap: rangeFromSteps(filters.marketCap, MARKET_CAP_STEPS),
    liquidity: rangeFromSteps(filters.liquidity, LIQUIDITY_STEPS),
    volume: rangeFromSteps(filters.volume, VOLUME_STEPS),
    age: filters.age,
    chain: filters.chain,
    change: filters.change,
    hideHighRisk: filters.hideHighRisk,
  };
}

/**
 * Public API filter contract. Numeric bounds are USD values, not UI slider indexes.
 * `extraKeys` lets the Next.js proxy allow its own `demo` or search `q` parameters.
 */
export function parseFilterQuery(params: URLSearchParams, extraKeys: readonly string[] = []): FilterCriteria {
  const extra = new Set(extraKeys);
  for (const key of params.keys()) {
    if (!QUERY_KEYS.has(key) && !extra.has(key)) throw new FilterQueryError(`Unknown filter parameter: ${key}`);
  }

  const read = (key: string): string | null => {
    const values = params.getAll(key);
    if (values.length > 1) throw new FilterQueryError(`Filter parameter "${key}" must appear once.`);
    return values[0] ?? null;
  };

  const number = (key: string): number | null => {
    const raw = read(key);
    if (raw == null) return null;
    if (raw.trim() === "") throw new FilterQueryError(`Filter parameter "${key}" must be a non-negative number.`);
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 1e15) {
      throw new FilterQueryError(`Filter parameter "${key}" must be a finite number between 0 and 1e15.`);
    }
    return value;
  };

  const range = (minKey: string, maxKey: string): NumericRange => {
    const min = number(minKey);
    const max = number(maxKey);
    if (min != null && max != null && min > max) {
      throw new FilterQueryError(`"${minKey}" cannot be greater than "${maxKey}".`);
    }
    return { min, max };
  };

  const rawAge = read("age") ?? "any";
  if (!AGE_VALUES.has(rawAge as AgeFilter)) throw new FilterQueryError('"age" must be any, 1d, 7d, 30d, 180d, or older.');
  const rawChange = read("change") ?? "any";
  if (!CHANGE_VALUES.has(rawChange as ChangeFilter)) throw new FilterQueryError('"change" must be any, gainers, losers, or movers.');
  const rawChain = read("chain") ?? "all";
  if (rawChain !== "all" && !/^[a-z0-9-]{2,30}$/.test(rawChain)) {
    throw new FilterQueryError('"chain" must be "all" or a lowercase chain id.');
  }
  const rawHideHighRisk = read("hideHighRisk") ?? "false";
  if (rawHideHighRisk !== "true" && rawHideHighRisk !== "false") {
    throw new FilterQueryError('"hideHighRisk" must be true or false.');
  }

  return {
    marketCap: range("minMarketCapUsd", "maxMarketCapUsd"),
    liquidity: range("minLiquidityUsd", "maxLiquidityUsd"),
    volume: range("minVolume24hUsd", "maxVolume24hUsd"),
    age: rawAge as AgeFilter,
    chain: rawChain,
    change: rawChange as ChangeFilter,
    hideHighRisk: rawHideHighRisk === "true",
  };
}

/** Converts the UI slider values to the stable, human-readable HTTP query contract. */
export function filtersToSearchParams(filters: Filters): URLSearchParams {
  const criteria = criteriaFromFilters(filters);
  const params = new URLSearchParams();
  const addRange = (prefix: string, range: NumericRange) => {
    if (range.min != null) params.set(`min${prefix}Usd`, String(range.min));
    if (range.max != null) params.set(`max${prefix}Usd`, String(range.max));
  };
  addRange("MarketCap", criteria.marketCap);
  addRange("Liquidity", criteria.liquidity);
  // The public key spells out the 24-hour window for clarity.
  if (criteria.volume.min != null) params.set("minVolume24hUsd", String(criteria.volume.min));
  if (criteria.volume.max != null) params.set("maxVolume24hUsd", String(criteria.volume.max));
  if (criteria.age !== "any") params.set("age", criteria.age);
  if (criteria.chain !== "all") params.set("chain", criteria.chain);
  if (criteria.change !== "any") params.set("change", criteria.change);
  if (criteria.hideHighRisk) params.set("hideHighRisk", "true");
  return params;
}

function inRange(value: number | null, range: NumericRange): boolean {
  if (range.min == null && range.max == null) return true;
  if (value == null) return false;
  return (range.min == null || value >= range.min) && (range.max == null || value <= range.max);
}

/** Shared server/client predicate so API filters match the existing dashboard behavior. */
export function matchesFilterCriteria(token: Token, criteria: FilterCriteria, now = Date.now()): boolean {
  if (criteria.chain !== "all" && token.chainId !== criteria.chain) return false;
  if (!inRange(token.marketCap, criteria.marketCap)) return false;
  if (!inRange(token.liquidityUsd, criteria.liquidity)) return false;
  if (!inRange(token.volume24h, criteria.volume)) return false;
  if (criteria.age !== "any") {
    if (!token.pairCreatedAt) return false;
    const age = now - token.pairCreatedAt;
    if (criteria.age === "older" ? age <= 180 * DAY : age > AGE_LIMITS[criteria.age]) return false;
  }
  if (criteria.change !== "any") {
    const change = token.priceChange.h24;
    if (change == null) return false;
    if (criteria.change === "gainers" && change <= 0) return false;
    if (criteria.change === "losers" && change >= 0) return false;
    if (criteria.change === "movers" && Math.abs(change) < 20) return false;
  }
  return !(criteria.hideHighRisk && hasHighRisk(token, now));
}

export function matchesFilters(token: Token, filters: Filters, now = Date.now()): boolean {
  return matchesFilterCriteria(token, criteriaFromFilters(filters), now);
}

export function countActiveFilters(filters: Filters): number {
  return (Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]).filter(
    (key) => JSON.stringify(filters[key]) !== JSON.stringify(DEFAULT_FILTERS[key]),
  ).length;
}

/** "popularity" keeps the order the data source returned. */
export function sortTokens(tokens: Token[], key: SortKey): Token[] {
  if (key === "popularity") return tokens;
  const value: Record<Exclude<SortKey, "popularity">, (token: Token) => number | null> = {
    volume: (token) => token.volume24h,
    marketCap: (token) => token.marketCap,
    liquidity: (token) => token.liquidityUsd,
    change: (token) => token.priceChange.h24,
    newest: (token) => token.pairCreatedAt,
  };
  const get = value[key];
  return [...tokens].sort((a, b) => (get(b) ?? -Infinity) - (get(a) ?? -Infinity));
}
