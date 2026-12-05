import type { Token } from "./types";

export type RiskLevel = "high" | "medium";

export interface RiskFlag {
  id: "liquidity" | "age" | "concentration" | "thin-pool" | "sell-pressure" | "volatility" | "rug-score" | "honeypot" | "wash-trading" | "insider" | "bundler" | "dev-hold" | "mint-authority" | "freeze-authority" | "owner-control" | "tax" | "lp-lock" | "unverified";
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

  const g = token.gmgnRisk;
  if (g) {
    if (g.rugRatio != null && g.rugRatio > 0.3) flags.push({ id: "rug-score", level: "high", label: "GMGN rug score", detail: `GMGN rug-risk estimate is ${Math.round(g.rugRatio * 100)}%.` });
    else if (g.rugRatio != null && g.rugRatio >= 0.1) flags.push({ id: "rug-score", level: "medium", label: "Elevated rug score", detail: `GMGN rug-risk estimate is ${Math.round(g.rugRatio * 100)}%.` });
    if (g.honeypot === true) flags.push({ id: "honeypot", level: "high", label: "Honeypot signal", detail: "GMGN reports that selling may be blocked. Verify with an independent simulation." });
    if (g.washTrading === true) flags.push({ id: "wash-trading", level: "high", label: "Wash trading", detail: "GMGN flags potentially artificial trading activity." });
    if (g.insiderPct != null && g.insiderPct >= 30) flags.push({ id: "insider", level: "high", label: "Insider flow", detail: `GMGN estimates insider trading at ${Math.round(g.insiderPct)}%.` });
    else if (g.insiderPct != null && g.insiderPct >= 10) flags.push({ id: "insider", level: "medium", label: "Insider activity", detail: `GMGN estimates insider trading at ${Math.round(g.insiderPct)}%.` });
    if (g.bundlerPct != null && g.bundlerPct >= 30) flags.push({ id: "bundler", level: "high", label: "Bundled launch", detail: `GMGN estimates bundled trading at ${Math.round(g.bundlerPct)}%.` });
    else if (g.bundlerPct != null && g.bundlerPct >= 10) flags.push({ id: "bundler", level: "medium", label: "Bundler activity", detail: `GMGN estimates bundled trading at ${Math.round(g.bundlerPct)}%.` });
    if (g.devHoldPct != null && g.devHoldPct >= 30) flags.push({ id: "dev-hold", level: "high", label: "Dev allocation", detail: `GMGN estimates the dev team still holds ${Math.round(g.devHoldPct)}%.` });
    else if (g.devHoldPct != null && g.devHoldPct >= 15) flags.push({ id: "dev-hold", level: "medium", label: "Dev holdings", detail: `GMGN estimates the dev team holds ${Math.round(g.devHoldPct)}%.` });
    if (g.mintAuthorityActive === true) flags.push({ id: "mint-authority", level: "high", label: "Mint authority active", detail: "GMGN reports mint authority has not been revoked (Solana)." });
    if (g.freezeAuthorityActive === true) flags.push({ id: "freeze-authority", level: "high", label: "Freeze authority active", detail: "GMGN reports freeze authority remains active (Solana)." });
    if (g.ownerRenounced === false) flags.push({ id: "owner-control", level: "medium", label: "Owner not renounced", detail: "GMGN reports contract ownership remains active; inspect the exact owner permissions." });
    if (g.buyTaxPct != null && g.sellTaxPct != null && Math.max(g.buyTaxPct, g.sellTaxPct) >= 10) flags.push({ id: "tax", level: "high", label: "High transfer tax", detail: `GMGN reports buy/sell tax of ${g.buyTaxPct}% / ${g.sellTaxPct}%.` });
    else if ((g.buyTaxPct ?? 0) >= 5 || (g.sellTaxPct ?? 0) >= 5) flags.push({ id: "tax", level: "medium", label: "Transfer tax", detail: `GMGN reports buy/sell tax of ${g.buyTaxPct ?? "?"}% / ${g.sellTaxPct ?? "?"}%.` });
    if (g.lockPct != null && g.lockPct < 50 && g.burnStatus !== "burn") flags.push({ id: "lp-lock", level: "medium", label: "Low LP lock", detail: `GMGN reports only ${Math.round(g.lockPct)}% locked; lock duration and locker legitimacy are not verified.` });
    if (g.openSource === false) flags.push({ id: "unverified", level: "medium", label: "Source unverified", detail: "GMGN reports that contract source code is not verified." });
  }

  return flags.sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
}

export const hasHighRisk = (token: Token, now = Date.now()) => assessRisk(token, now).some((f) => f.level === "high");
