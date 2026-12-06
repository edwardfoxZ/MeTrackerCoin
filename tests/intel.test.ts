import { describe, expect, it } from "vitest";
import { assessCredibility } from "@/lib/credibility";
import { parseGoplus, parseRugcheck } from "@/lib/intel/holders";
import { computeTraders, parseTrades } from "@/lib/intel/traders";
import { mergeEdges, parseSolanaTx } from "@/lib/intel/wallet";
import { mockTokens } from "@/lib/providers/mock";

const MINT = "MintMintMintMintMintMintMintMintMintMint1";

describe("trader PnL", () => {
  const trade = (n: number, wallet: string, side: "buy" | "sell", amount: number, usd: number) => ({ wallet, side, amount, usd, at: n, tx: String(n) });

  it("realizes profit on average cost and values what is left", () => {
    const rows = computeTraders(
      [trade(1, "A", "buy", 100, 100), trade(2, "A", "buy", 100, 300), trade(3, "A", "sell", 100, 400)],
      4,
    );
    const a = rows[0]!;
    expect(a.realizedUsd).toBeCloseTo(200); // sold 100 units for 400, average cost 2 -> 200 profit
    expect(a.unrealizedUsd).toBeCloseTo(100 * 4 - 200); // 100 units left, cost 200
    expect(a.totalPnlUsd).toBeCloseTo(400);
  });

  it("keeps sells of tokens bought before the sample out of realized profit", () => {
    const a = computeTraders([trade(1, "B", "sell", 50, 500)], 1)[0]!;
    expect(a.realizedUsd).toBe(0);
    expect(a.unmatchedSellUsd).toBe(500);
  });

  it("parses GeckoTerminal trades, deciding direction by token side", () => {
    const raw = { data: [
      { attributes: { tx_from_address: "W1", block_timestamp: "2026-12-05T10:00:00Z", volume_in_usd: "50", to_token_address: "TOK", from_token_address: "SOL", to_token_amount: "1000", from_token_amount: "0.3", tx_hash: "h1" } },
      { attributes: { tx_from_address: "W1", block_timestamp: "2026-12-05T10:05:00Z", volume_in_usd: "70", to_token_address: "SOL", from_token_address: "tok", to_token_amount: "0.4", from_token_amount: "1000", tx_hash: "h2" } },
      { attributes: { tx_from_address: "W2", block_timestamp: "bad", volume_in_usd: "5" } },
    ] };
    const trades = parseTrades(raw, "TOK");
    expect(trades.map((t) => [t.side, t.amount])).toEqual([["buy", 1000], ["sell", 1000]]);
    expect(computeTraders(trades, 0.07)[0]!.realizedUsd).toBeCloseTo(20);
  });
});

describe("providers", () => {
  it("reads a RugCheck report, treating a null authority as revoked", () => {
    const intel = parseRugcheck({
      creator: "DEV", mintAuthority: null, freezeAuthority: "FRZ", totalHolders: 900, rugged: false, graphInsidersDetected: 2,
      markets: [{ pubkey: "POOL" }],
      topHolders: [{ address: "ta1", owner: "POOL", pct: 20 }, { address: "ta2", owner: "DEV", pct: 5.5, insider: true }, { address: "ta3", pct: 3 }],
      risks: [{ name: "Top 10 holders high ownership", level: "danger", description: "x" }],
    }, "solana", "M");
    expect(intel.mintAuthorityActive).toBe(false);
    expect(intel.freezeAuthorityActive).toBe(true);
    expect(intel.holders.map((h) => h.isPool)).toEqual([true, false, false]);
    expect(intel.dev).toEqual({ address: "DEV", holdPct: 5.5 });
    expect(parseRugcheck({}, "solana", "M").mintAuthorityActive).toBeNull();
  });

  it("converts GoPlus fractions to percent and flags a honeypot", () => {
    const intel = parseGoplus({ result: { "0xabc": { holder_count: "10", is_honeypot: "1", holders: [{ address: "0x1", percent: "0.25" }], creator_address: "0xc", creator_percent: "0.01" } } }, "ethereum", "0xABC");
    expect(intel.holders[0]!.pct).toBeCloseTo(25);
    expect(intel.dev!.holdPct).toBeCloseTo(1);
    expect(intel.honeypot).toBe(true);
    expect(parseGoplus({ result: {} }, "ethereum", "0xabc").available).toBe(false);
  });
});

describe("wallet routes", () => {
  const tx = {
    blockTime: 1_800_000_000,
    transaction: { message: { instructions: [{ program: "system", parsed: { type: "transfer", info: { source: "FUNDER", destination: "ME", lamports: 2_000_000_000 } } }, { program: "system", parsed: { type: "transfer", info: { source: "X", destination: "Y", lamports: 9e9 } } }] } },
    meta: {
      err: null,
      innerInstructions: [],
      preTokenBalances: [{ mint: MINT, owner: "POOLAUTH", uiTokenAmount: { uiAmount: 1000 } }],
      postTokenBalances: [{ mint: MINT, owner: "POOLAUTH", uiTokenAmount: { uiAmount: 900 } }, { mint: MINT, owner: "ME", uiTokenAmount: { uiAmount: 100 } }],
    },
  };

  it("finds SOL funding and token counterparties, ignoring unrelated transfers", () => {
    const edges = parseSolanaTx(tx, "ME", MINT);
    expect(edges).toEqual([
      { from: "FUNDER", to: "ME", kind: "sol", amount: 2, at: 1_800_000_000_000 },
      { from: "POOLAUTH", to: "ME", kind: "token", amount: 100, at: 1_800_000_000_000 },
    ]);
  });
  it("skips failed transactions and merges repeats", () => {
    expect(parseSolanaTx({ ...tx, meta: { err: {} } }, "ME", MINT)).toEqual([]);
    const merged = mergeEdges([...parseSolanaTx(tx, "ME", MINT), ...parseSolanaTx(tx, "ME", MINT)]);
    expect(merged[0]).toMatchObject({ count: 2, amount: expect.any(Number) });
  });
});

describe("credibility", () => {
  const token = mockTokens().find((t) => t.symbol === "WIF")!;
  const good = parseRugcheck({
    creator: "DEV", mintAuthority: null, freezeAuthority: null, rugged: false, graphInsidersDetected: 0,
    topHolders: Array.from({ length: 10 }, (_, i) => ({ owner: `H${i}`, address: `a${i}`, pct: 1.5 })),
  }, "solana", "M");

  it("scores a clean token high and lists each factor", () => {
    const c = assessCredibility(token, good);
    expect(c.score).toBeGreaterThanOrEqual(90);
    expect(c.verdict).toBe("Credible-looking");
    expect(c.factors.every((f) => f.points != null)).toBe(true);
  });
  it("refuses to rate a token with too little data", () => {
    const c = assessCredibility({ ...token, liquidityUsd: null, pairCreatedAt: null }, null);
    expect(c.score).toBeNull();
    expect(c.verdict).toBe("Unrated");
  });
  it("caps a honeypot and punishes active authorities", () => {
    expect(assessCredibility(token, { ...good, honeypot: true }).score).toBeLessThanOrEqual(10);
    const weak = assessCredibility(token, { ...good, mintAuthorityActive: true, freezeAuthorityActive: true });
    expect(weak.score!).toBeLessThan(assessCredibility(token, good).score!);
  });
});
