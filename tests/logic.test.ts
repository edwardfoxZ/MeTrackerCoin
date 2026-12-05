import { describe, expect, it } from "vitest";
import { pairsToTokens, safeUrl } from "@/lib/dexscreener/normalize";
import { DEFAULT_FILTERS, matchesFilters, sortTokens } from "@/lib/filters";
import { formatAge, formatPercent, formatPrice } from "@/lib/format";
import { mockTokens } from "@/lib/providers/mock";
import { rankMatches, scoreToken } from "@/lib/ranking";
import { assessRisk } from "@/lib/risk";

const tokens = mockTokens();
const bySymbol = (s: string) => tokens.find((t) => t.symbol === s)!;

describe("format", () => {
  it("compresses leading zeros in tiny prices", () => {
    expect(formatPrice(0.0000123)).toBe("$0.0₄123");
    expect(formatPrice(0.7321)).toBe("$0.7321");
    expect(formatPrice(0.0048)).toBe("$0.0048");
    expect(formatPrice(null)).toBe("—");
  });
  it("formats percent and age", () => {
    expect(formatPercent(12.5)).toBe("+12.5%");
    expect(formatPercent(-3)).toBe("-3.0%");
    expect(formatAge(1_000, 1_000 + 3 * 86_400_000)).toBe("3d");
  });
});

describe("normalize", () => {
  const pool = (pairAddress: string, liq: number, vol: number, created: number) => ({
    chainId: "solana",
    pairAddress,
    baseToken: { address: "Abc", symbol: "T", name: "Test" },
    liquidity: { usd: liq },
    volume: { h24: vol },
    pairCreatedAt: created,
    priceUsd: "0.5",
  });

  it("merges pools and skips idle pools with large liquidity", () => {
    const [t, ...rest] = pairsToTokens([pool("idle", 9e9, 0, 500), pool("main", 1e5, 5e4, 900)]);
    expect(rest).toHaveLength(0);
    expect(t!.pairAddress).toBe("main");
    expect(t!.pairCreatedAt).toBe(500);
    expect(t!.priceUsd).toBe(0.5);
    expect(t!.marketCap).toBeNull();
  });
  it("tolerates junk and rejects non-http links", () => {
    expect(pairsToTokens([{}, { chainId: "x" }])).toEqual([]);
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("https://example.com")).toBe("https://example.com/");
  });
});

describe("risk", () => {
  it("flags a new, illiquid, concentrated token", () => {
    const ids = assessRisk(bySymbol("RUGME")).map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(["liquidity", "age", "concentration", "volatility"]));
  });
  it("does not flag an established deep-pool token", () => {
    expect(assessRisk(bySymbol("PEPE"))).toEqual([]);
  });
});

describe("filters and ranking", () => {
  it("passes everything by default", () => {
    expect(tokens.every((t) => matchesFilters(t, DEFAULT_FILTERS))).toBe(true);
  });
  it("filters by chain, range, age and risk", () => {
    expect(tokens.filter((t) => matchesFilters(t, { ...DEFAULT_FILTERS, chain: "base" })).every((t) => t.chainId === "base")).toBe(true);
    expect(matchesFilters(bySymbol("RUGME"), { ...DEFAULT_FILTERS, hideHighRisk: true })).toBe(false);
    expect(matchesFilters(bySymbol("RUGME"), { ...DEFAULT_FILTERS, liquidity: [3, 8] })).toBe(false);
    expect(matchesFilters(bySymbol("PEPE"), { ...DEFAULT_FILTERS, age: "7d" })).toBe(false);
    expect(matchesFilters({ ...bySymbol("PEPE"), marketCap: null }, { ...DEFAULT_FILTERS, marketCap: [1, 12] })).toBe(false);
  });
  it("sorts without mutating", () => {
    const before = tokens.map((t) => t.id);
    expect(sortTokens(tokens, "change")[0]!.symbol).toBe("RUGME");
    expect(tokens.map((t) => t.id)).toEqual(before);
  });
  it("ignores paid boosts and excludes high-risk tokens from matches", () => {
    const t = bySymbol("WIF");
    expect(scoreToken({ ...t, boosts: 500 }).score).toBe(scoreToken(t).score);
    expect(rankMatches(tokens).map((m) => m.token.symbol)).not.toContain("RUGME");
  });
});
