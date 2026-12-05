import type { Token } from "./types";

export type RiskLevel = "high" | "medium";

export interface RiskFlag {
  id: "liquidity" | "age" | "concentration" | "thin-pool" | "sell-pressure" | "volatility";
  level: RiskLevel;
  label: string;
  detail: string;
}

export const RISK_THRESHOLDS = {
  liquidityHigh: 10_000,
  liquidityMedium: 50_000,
  ageHighMs: 24 * 3_600_000,
  ageMediumMs: 7 * 24 * 3_600_000,
  concentrationHigh: 50,
  concentrationMedium: 30,
  thinPoolRatio: 0.02,
} as const;

/** Simple heuristics. An empty result does NOT mean a token is safe. */
export function assessRisk(token: Token, now = Date.now()): RiskFlag[] {
  const t = RISK_THRESHOLDS;
  const flags: RiskFlag[] = [];
  const liq = token.liquidityUsd;

  if (liq == null) {
    flags.push({ id: "liquidity", level: "medium", label: "Liq unknown", detail: "No liquidity figure is reported for the main pool." });
  } else if (liq < t.liquidityHigh) {
    flags.push({ id: "liquidity", level: "high", label: "Very low liq", detail: "Under $10K liquidity. Exiting a position may be very costly or impossible." });
  } else if (liq < t.liquidityMedium) {
    flags.push({ id: "liquidity", level: "medium", label: "Low liq", detail: "Under $50K liquidity. Expect heavy slippage." });
  }

  if (token.pairCreatedAt) {
    const age = now - token.pairCreatedAt;
    if (age < t.ageHighMs) flags.push({ id: "age", level: "high", label: "< 24h old", detail: "The oldest known pool was created in the last day." });
    else if (age < t.ageMediumMs) flags.push({ id: "age", level: "medium", label: "New", detail: "The oldest known pool is under a week old." });
  }

  const top = token.topHolderPct;
  if (top != null && top >= t.concentrationMedium) {
    flags.push({
      id: "concentration",
      level: top >= t.concentrationHigh ? "high" : "medium",
      label: "Concentrated",
      detail: `Top wallets hold about ${Math.round(top)}% of supply.`,
    });
  }

  // Deep pools are exempt: large caps routinely have a small liquidity/market-cap ratio.
  if (liq != null && liq < 1_000_000 && token.marketCap && liq / token.marketCap < t.thinPoolRatio) {
    flags.push({ id: "thin-pool", level: "medium", label: "Thin vs mcap", detail: "Liquidity is under 2% of market cap." });
  }

  const { buys24h: buys, sells24h: sells } = token;
  if (buys != null && sells != null && buys + sells >= 100 && sells > buys * 2) {
    flags.push({ id: "sell-pressure", level: "medium", label: "Sell pressure", detail: "Sell transactions are more than double buys over 24h." });
  }

  const change = token.priceChange.h24;
  if (change != null && (change <= -50 || change >= 200)) {
    flags.push({ id: "volatility", level: change <= -50 ? "high" : "medium", label: change < 0 ? "Crashing" : "Parabolic", detail: "Extreme price move in the last 24h." });
  }

  return flags.sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
}

export const hasHighRisk = (token: Token, now = Date.now()) => assessRisk(token, now).some((f) => f.level === "high");
