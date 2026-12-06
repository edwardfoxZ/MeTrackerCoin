import type { Token, TokenSecuritySignals } from "./types";

export type RiskLevel = "high" | "medium";

export interface RiskFlag {
  id: "liquidity" | "age" | "concentration" | "thin-pool" | "sell-pressure" | "volatility" | "rug-score" | "honeypot" | "wash-trading" | "insider" | "bundler" | "dev-hold" | "mint-authority" | "freeze-authority" | "owner-control" | "tax" | "lp-lock" | "lp-unlocked" | "blacklist" | "transfer-pausable" | "proxy" | "source-unverified" | "rugged" | "adjustable-limits";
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

/** Rule-based contract, liquidity and market flags. Missing provider data stays unknown, not safe. */
export function assessRisk(token: Token, now = Date.now()): RiskFlag[] {
  const thresholds = RISK_THRESHOLDS;
  const flags: RiskFlag[] = [];
  const add = (id: RiskFlag["id"], level: RiskLevel, label: string, detail: string) => {
    if (!flags.some((flag) => flag.id === id)) flags.push({ id, level, label, detail });
  };
  const liquidity = token.liquidityUsd;

  if (liquidity == null) {
    add("liquidity", "medium", "Liq unknown", "No liquidity figure is reported for the main pool.");
  } else if (liquidity < thresholds.liquidityHigh) {
    add("liquidity", "high", "Very low liq", "Under $10K liquidity. Exiting a position may be very costly or impossible.");
  } else if (liquidity < thresholds.liquidityMedium) {
    add("liquidity", "medium", "Low liq", "Under $50K liquidity. Expect heavy slippage.");
  }

  if (token.pairCreatedAt) {
    const age = now - token.pairCreatedAt;
    if (age < thresholds.ageHighMs) add("age", "high", "< 24h old", "The oldest known pool was created in the last day.");
    else if (age < thresholds.ageMediumMs) add("age", "medium", "New", "The oldest known pool is under a week old.");
  }

  const signals = token.securitySignals;
  const top = token.topHolderPct ?? signals?.top10HolderPct ?? token.gmgnRisk?.top10HolderPct;
  if (top != null && top >= thresholds.concentrationMedium) {
    add(
      "concentration",
      top >= thresholds.concentrationHigh ? "high" : "medium",
      "Concentrated",
      `Top wallets hold about ${Math.round(top)}% of supply.`,
    );
  }

  // Deep pools are exempt: large caps routinely have a small liquidity/market-cap ratio.
  if (liquidity != null && liquidity < 1_000_000 && token.marketCap && liquidity / token.marketCap < thresholds.thinPoolRatio) {
    add("thin-pool", "medium", "Thin vs mcap", "Liquidity is under 2% of market cap.");
  }

  const { buys24h: buys, sells24h: sells } = token;
  if (buys != null && sells != null && buys + sells >= 100 && sells > buys * 2) {
    add("sell-pressure", "medium", "Sell pressure", "Sell transactions are more than double buys over 24h.");
  }

  const change = token.priceChange.h24;
  if (change != null && (change <= -50 || change >= 200)) {
    add("volatility", change <= -50 ? "high" : "medium", change < 0 ? "Crashing" : "Parabolic", "Extreme price move in the last 24h.");
  }

  const gmgn = token.gmgnRisk;
  if (gmgn) {
    if (gmgn.rugRatio != null && gmgn.rugRatio > 0.3) add("rug-score", "high", "GMGN rug score", `GMGN rug-risk estimate is ${Math.round(gmgn.rugRatio * 100)}%.`);
    else if (gmgn.rugRatio != null && gmgn.rugRatio >= 0.1) add("rug-score", "medium", "Elevated rug score", `GMGN rug-risk estimate is ${Math.round(gmgn.rugRatio * 100)}%.`);
    if (gmgn.honeypot === true) add("honeypot", "high", "Honeypot signal", "GMGN reports that selling may be blocked. Verify with an independent simulation.");
    if (gmgn.washTrading === true) add("wash-trading", "high", "Wash trading", "GMGN flags potentially artificial trading activity.");
    if (gmgn.insiderPct != null && gmgn.insiderPct >= 30) add("insider", "high", "Insider flow", `GMGN estimates insider trading at ${Math.round(gmgn.insiderPct)}%.`);
    else if (gmgn.insiderPct != null && gmgn.insiderPct >= 10) add("insider", "medium", "Insider activity", `GMGN estimates insider trading at ${Math.round(gmgn.insiderPct)}%.`);
    if (gmgn.bundlerPct != null && gmgn.bundlerPct >= 30) add("bundler", "high", "Bundled launch", `GMGN estimates bundled trading at ${Math.round(gmgn.bundlerPct)}%.`);
    else if (gmgn.bundlerPct != null && gmgn.bundlerPct >= 10) add("bundler", "medium", "Bundler activity", `GMGN estimates bundler activity at ${Math.round(gmgn.bundlerPct)}%.`);
    if (gmgn.devHoldPct != null && gmgn.devHoldPct >= 30) add("dev-hold", "high", "Dev allocation", `GMGN estimates the dev team still holds ${Math.round(gmgn.devHoldPct)}%.`);
    else if (gmgn.devHoldPct != null && gmgn.devHoldPct >= 15) add("dev-hold", "medium", "Dev holdings", `GMGN estimates the dev team holds ${Math.round(gmgn.devHoldPct)}%.`);
    if (gmgn.mintAuthorityActive === true) add("mint-authority", "high", "Mint authority active", "GMGN reports mint authority has not been revoked.");
    if (gmgn.freezeAuthorityActive === true) add("freeze-authority", "high", "Freeze authority active", "GMGN reports freeze authority remains active.");
    if (gmgn.ownerRenounced === false) add("owner-control", "medium", "Owner not renounced", "GMGN reports ownership remains active; exact permissions are not enumerated.");
    if (gmgn.buyTaxPct != null && gmgn.sellTaxPct != null && Math.max(gmgn.buyTaxPct, gmgn.sellTaxPct) >= 10) add("tax", "high", "High transfer tax", `GMGN reports buy/sell tax of ${gmgn.buyTaxPct}% / ${gmgn.sellTaxPct}%.`);
    else if ((gmgn.buyTaxPct ?? 0) >= 5 || (gmgn.sellTaxPct ?? 0) >= 5) add("tax", "medium", "Transfer tax", `GMGN reports buy/sell tax of ${gmgn.buyTaxPct ?? "?"}% / ${gmgn.sellTaxPct ?? "?"}%.`);
    if (gmgn.lockPct != null && gmgn.lockPct < 50 && gmgn.burnStatus !== "burn") add("lp-lock", "medium", "Low LP lock", `GMGN reports only ${Math.round(gmgn.lockPct)}% locked; lock duration and locker legitimacy are not verified.`);
    if (gmgn.openSource === false) add("source-unverified", "medium", "Source unverified", "GMGN reports that contract source code is not verified.");
  }

  if (signals) addSecurityFlags(signals, now, add);

  return flags.sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
}

export function assessSecuritySignals(signals: TokenSecuritySignals, now = Date.now()): RiskFlag[] {
  const flags: RiskFlag[] = [];
  const add = (id: RiskFlag["id"], level: RiskLevel, label: string, detail: string) => {
    if (!flags.some((flag) => flag.id === id)) flags.push({ id, level, label, detail });
  };
  addSecurityFlags(signals, now, add);
  return flags.sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
}

function addSecurityFlags(
  signals: TokenSecuritySignals,
  now: number,
  add: (id: RiskFlag["id"], level: RiskLevel, label: string, detail: string) => void,
) {
  const source = signals.sources.length ? signals.sources.join(" / ") : "Risk provider";
  if (signals.rugged === true) add("rugged", "high", "Reported rugged", `${source} reports this token as rugged.`);
  if (signals.honeypot === true) add("honeypot", "high", "Honeypot signal", `${source} reports selling may be blocked; verify with an independent simulation.`);
  if (signals.mintAuthorityActive === true) add("mint-authority", "high", "Mint authority active", `${source} reports that more tokens may be minted.`);
  if (signals.freezeAuthorityActive === true) add("freeze-authority", "high", "Freeze authority active", `${source} reports that token accounts may be frozen.`);
  if (signals.blacklistFunction === true) add("blacklist", "high", "Blacklist control", `${source} reports a wallet-blocking function.`);
  if (signals.transferPausable === true) add("transfer-pausable", "high", "Transfers can be paused", `${source} reports that transfers may be paused.`);
  if (signals.ownerRenounced === false) add("owner-control", "medium", "Owner not renounced", `${source} reports active ownership; inspect the exact permissions.`);
  if (signals.proxy === true) add("proxy", "medium", "Upgradeable proxy", `${source} reports a proxy; implementation or upgrade authority may change.`);
  if (signals.verifiedSource === false) add("source-unverified", "medium", "Source unverified", `${source} reports unverified contract source.`);
  if (signals.taxModifiable === true) add("tax", "high", "Tax can be changed", `${source} reports owner-controlled or adjustable transfer taxes.`);
  if (signals.limitsModifiable === true) add("adjustable-limits", "high", "Trading limits can change", `${source} reports adjustable transaction or wallet limits.`);

  const highestTax = Math.max(signals.buyTaxPct ?? 0, signals.sellTaxPct ?? 0);
  if (highestTax >= 10) add("tax", "high", "High transfer tax", `${source} reports up to ${Math.round(highestTax)}% tax.`);
  else if (highestTax >= 5) add("tax", "medium", "Transfer tax", `${source} reports up to ${Math.round(highestTax)}% tax.`);

  const top10 = signals.top10HolderPct;
  if (top10 != null && top10 >= 50) add("concentration", "high", "Top holders concentrated", `Provider-reported top-holder share is ${Math.round(top10)}%.`);
  else if (top10 != null && top10 >= 30) add("concentration", "medium", "Top holders concentrated", `Provider-reported top-holder share is ${Math.round(top10)}%.`);
  if (signals.devHoldPct != null && signals.devHoldPct >= 30) add("dev-hold", "high", "Dev allocation", `Provider estimates the dev wallet/team holds ${Math.round(signals.devHoldPct)}%.`);
  else if (signals.devHoldPct != null && signals.devHoldPct >= 15) add("dev-hold", "medium", "Dev holdings", `Provider estimates the dev wallet/team holds ${Math.round(signals.devHoldPct)}%.`);
  if (signals.insiderPct != null && signals.insiderPct >= 30) add("insider", "high", "Insider concentration", `Provider estimates insider-linked wallets hold ${Math.round(signals.insiderPct)}%.`);
  else if (signals.insiderPct != null && signals.insiderPct >= 10) add("insider", "medium", "Insider activity", `Provider estimates insider-linked wallets hold ${Math.round(signals.insiderPct)}%.`);
  if (signals.bundlerPct != null && signals.bundlerPct >= 30) add("bundler", "high", "Bundled launch", `Provider estimates bundled launch activity at ${Math.round(signals.bundlerPct)}%.`);
  else if (signals.bundlerPct != null && signals.bundlerPct >= 10) add("bundler", "medium", "Bundler activity", `Provider estimates bundled launch activity at ${Math.round(signals.bundlerPct)}%.`);

  if (signals.lpUnlocked === true) {
    add("lp-unlocked", "high", "LP reported unlocked", `${source} reports that LP tokens are not locked; verify pool ownership on-chain.`);
  } else if (signals.lpBurned !== true && signals.lpUnlockAt != null && signals.lpUnlockAt <= now) {
    add("lp-unlocked", "high", "LP lock expired", "The provider-reported LP unlock time has passed; verify the locker and position on-chain.");
  } else if (signals.lpUnlockAt != null && signals.lpUnlockAt <= now + 30 * 86_400_000) {
    add("lp-lock", "high", "LP unlock soon", "Provider-reported LP liquidity unlocks within 30 days.");
  } else if (signals.lpUnlockAt != null && signals.lpUnlockAt <= now + 180 * 86_400_000) {
    add("lp-lock", "medium", "Short LP lock", "Provider-reported LP liquidity unlocks within 6 months.");
  }

  if (signals.lpLockedPct != null && signals.lpLockedPct < 50) {
    if (signals.lpBurned === true) {
      add("lp-lock", "medium", "LP signal conflict", "A provider reports burned LP while another reports a low locked share; verify each pool position on-chain.");
    } else {
      add(
        signals.lpLockedPct <= 0 ? "lp-unlocked" : "lp-lock",
        signals.lpLockedPct <= 0 ? "high" : "medium",
        signals.lpLockedPct <= 0 ? "LP not locked" : "Low LP lock",
        `Provider reports ${Math.round(signals.lpLockedPct)}% locked. Locker legitimacy and unlock data may be unavailable.`,
      );
    }
  }
}

export const hasHighRisk = (token: Token, now = Date.now()) => assessRisk(token, now).some((flag) => flag.level === "high");
