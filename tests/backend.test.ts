import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../Server/app";
import { parseGoPlusSignals, parseRugCheckSignals, type SecurityBundle } from "../Server/security";
import { criteriaFromFilters, DEFAULT_FILTERS, FilterQueryError, filtersToSearchParams, matchesFilterCriteria, parseFilterQuery } from "@/lib/filters";
import { assessRisk } from "@/lib/risk";
import type { Token, TokenSecuritySignals } from "@/lib/types";

const token = (address: string, patch: Partial<Token> = {}): Token => ({
  id: `solana:${address}`,
  chainId: "solana",
  address,
  pairAddress: `pool-${address}`,
  dexId: "test-dex",
  name: address,
  symbol: address.toUpperCase(),
  logoUrl: null,
  priceUsd: 1,
  priceChange: { m5: 0, h1: 0, h6: 0, h24: 5 },
  marketCap: 500_000,
  fdv: 500_000,
  liquidityUsd: 100_000,
  volume24h: 200_000,
  buys24h: 100,
  sells24h: 80,
  pairCreatedAt: Date.now() - 20 * 86_400_000,
  url: "https://dexscreener.com/solana/pool",
  websites: [],
  socials: [],
  boosts: 0,
  curated: false,
  ...patch,
});

function signals(patch: Partial<TokenSecuritySignals> = {}): TokenSecuritySignals {
  return {
    sources: ["goplus"], checkedAt: Date.now(),
    honeypot: null, mintAuthorityActive: null, freezeAuthorityActive: null, ownerRenounced: null,
    blacklistFunction: null, transferPausable: null, proxy: null, verifiedSource: null, taxModifiable: null, limitsModifiable: null,
    buyTaxPct: null, sellTaxPct: null, top10HolderPct: null, devHoldPct: null, insiderPct: null, bundlerPct: null,
    lpLockedPct: null, lpUnlocked: null, lpBurned: null, lpLockerAddress: null, lpUnlockAt: null, rugged: null,
    ...patch,
  };
}

const emptyBundle = (risk: TokenSecuritySignals | null): SecurityBundle => ({
  signals: risk,
  providers: {
    goplus: { status: risk ? "reported" : "no_record" },
    rugcheck: { status: "not_configured" },
    gmgn: { status: "not_configured" },
  },
});

describe("shared backend filter contract", () => {
  it("round-trips the existing slider choices to numeric API bounds", () => {
    const filters = {
      ...DEFAULT_FILTERS,
      marketCap: [3, 9] as [number, number],
      liquidity: [2, 7] as [number, number],
      volume: [4, 9] as [number, number],
      age: "30d" as const,
      chain: "solana",
      change: "movers" as const,
      hideHighRisk: true,
    };
    const parsed = parseFilterQuery(filtersToSearchParams(filters));
    expect(parsed).toEqual(criteriaFromFilters(filters));
    expect(matchesFilterCriteria(token("abc", { priceChange: { m5: 0, h1: 0, h6: 0, h24: 25 } }), parsed)).toBe(true);
    expect(matchesFilterCriteria(token("abc", { marketCap: 10_000 }), parsed)).toBe(false);
  });

  it("rejects contradictory or unknown query parameters", () => {
    expect(() => parseFilterQuery(new URLSearchParams("minLiquidityUsd=50000&maxLiquidityUsd=10000"))).toThrow(FilterQueryError);
    expect(() => parseFilterQuery(new URLSearchParams("maxLiqudityUsd=10000"))).toThrow(/Unknown filter parameter/);
    expect(() => parseFilterQuery(new URLSearchParams("age=forever"))).toThrow(/age/);
  });
});

describe("third-party security normalization", () => {
  it("normalizes GoPlus tax, mint, blacklist, holder and LP-holder data", () => {
    const parsed = parseGoPlusSignals({ result: { "0xabc": {
      is_honeypot: "1", is_mintable: "1", is_blacklisted: "1", transfer_pausable: "1", is_proxy: "1", is_open_source: "0",
      buy_tax: "0.02", sell_tax: "0.15", slippage_modifiable: "1", anti_whale_modifiable: "1", creator_percent: "0.2", owner_address: "0x1111111111111111111111111111111111111111",
      holders: [{ percent: "0.3" }, { percent: "0.2" }],
      lp_holders: [{ address: "0x2222222222222222222222222222222222222222", percent: "0.6", is_locked: "0" }, { address: "0x3333333333333333333333333333333333333333", percent: "0.4", is_locked: "0" }],
    } } }, "ethereum", "0xAbC");
    expect(parsed).toMatchObject({
      honeypot: true,
      mintAuthorityActive: true,
      blacklistFunction: true,
      transferPausable: true,
      proxy: true,
      verifiedSource: false,
      taxModifiable: true,
      limitsModifiable: true,
      buyTaxPct: 2,
      sellTaxPct: 15,
      top10HolderPct: 50,
      devHoldPct: 20,
      lpLockedPct: 0,
      lpUnlocked: true,
    });
    expect(assessRisk(token("abc", { securitySignals: parsed! })).map((flag) => flag.id)).toEqual(expect.arrayContaining([
      "honeypot", "mint-authority", "blacklist", "transfer-pausable", "proxy", "tax", "lp-unlocked", "adjustable-limits",
    ]));
  });

  it("keeps Solana authority and LP-lock evidence unknown unless RugCheck reports it", () => {
    const parsed = parseRugCheckSignals({
      creator: "DEV", mintAuthority: null, freezeAuthority: "FREEZE", rugged: false,
      topHolders: [{ owner: "DEV", address: "dev-token-account", pct: 25, insider: true }, { owner: "WALLET", address: "holder-token-account", pct: 10, insider: false }],
      risks: [{ name: "LP liquidity not locked", level: "danger" }],
      markets: [{ pubkey: "POOL" }],
    });
    expect(parsed).toMatchObject({
      mintAuthorityActive: false,
      freezeAuthorityActive: true,
      rugged: false,
      top10HolderPct: 35,
      devHoldPct: 25,
      insiderPct: 25,
      lpUnlocked: true,
      lpLockedPct: null,
    });
  });
});

describe("Fastify API filter integration", () => {
  afterEach(() => vi.restoreAllMocks());

  it("filters server-side and reports incomplete risk coverage", async () => {
    const clean = token("clean");
    const honeypot = token("honeypot");
    const app = createApp({
      logger: false,
      services: {
        discover: async () => ({
          tokens: [clean, honeypot], sourceStatus: [], failedSources: [], partial: false, updatedAt: Date.now(),
        }),
        getSecurityBundle: async (_chain, address) => emptyBundle(address === "honeypot" ? signals({ honeypot: true }) : signals({ honeypot: false })),
      },
    });
    try {
      const response = await app.inject({ method: "GET", url: "/v1/discover?chain=solana&minLiquidityUsd=10000&hideHighRisk=true" });
      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.tokens.map((item: Token) => item.address)).toEqual(["clean"]);
      expect(body.filtering).toMatchObject({
        totalBefore: 2, totalAfter: 1,
        riskScan: { requested: true, candidates: 2, scanned: 2, withProviderData: 2, withoutProviderData: 0, notScanned: 0 },
      });
      expect(body.availableChains).toEqual(["solana"]);
    } finally {
      await app.close();
    }
  });

  it("keeps unknown-risk candidates visible but reports incomplete provider coverage", async () => {
    const unknown = token("unknown");
    const app = createApp({
      logger: false,
      services: {
        discover: async () => ({
          tokens: [unknown], sourceStatus: [], failedSources: [], partial: false, updatedAt: Date.now(),
        }),
        getSecurityBundle: async () => emptyBundle(null),
      },
    });
    try {
      const response = await app.inject({ method: "GET", url: "/v1/discover?hideHighRisk=true" });
      const body = response.json();
      expect(body.tokens.map((item: Token) => item.address)).toEqual(["unknown"]);
      expect(body.partial).toBe(true);
      expect(body.filtering.riskScan).toMatchObject({ candidates: 1, scanned: 1, withProviderData: 0, withoutProviderData: 1, notScanned: 0 });
    } finally {
      await app.close();
    }
  });

  it("rejects malformed filters and validates the search query", async () => {
    const app = createApp({ logger: false });
    try {
      const malformed = await app.inject({ method: "GET", url: "/v1/discover?minLiquidityUsd=9&maxLiquidityUsd=2" });
      expect(malformed.statusCode).toBe(400);
      const missingSearch = await app.inject({ method: "GET", url: "/v1/search?age=7d" });
      expect(missingSearch.statusCode).toBe(400);
      expect(missingSearch.json().error).toMatch(/Query/);
    } finally {
      await app.close();
    }
  });
});
