import { hasHighRisk } from "./risk";
import type { Match, Token } from "./types";

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const logScale = (v: number, min: number, max: number) =>
  clamp((Math.log10(Math.max(v, 1)) - Math.log10(min)) / (Math.log10(max) - Math.log10(min)));

/**
 * Transparent heuristic used until a real AI provider is connected.
 * Paid boosts are deliberately NOT an input.
 */
export function scoreToken(token: Token): Match {
  const volume = token.volume24h ?? 0;
  const liquidity = token.liquidityUsd ?? 0;
  const change = token.priceChange.h24 ?? 0;
  const buys = token.buys24h ?? 0;
  const sells = token.sells24h ?? 0;
  const buyShare = buys + sells > 0 ? buys / (buys + sells) : 0.5;

  const score = Math.round(
    40 * logScale(volume, 1e4, 1e8) +
      30 * logScale(liquidity, 1e4, 1e7) +
      20 * clamp(change / 50) +
      10 * clamp((buyShare - 0.4) / 0.3),
  );

  const reasons: string[] = [];
  if (volume >= 1e6) reasons.push("High volume");
  if (change >= 10) reasons.push("Momentum");
  if (liquidity >= 5e5) reasons.push("Deep liquidity");
  if (buyShare >= 0.55) reasons.push("Buy-heavy");

  return { token, score, reasons: reasons.slice(0, 2) };
}

export function rankMatches(tokens: Token[], limit = 10): Match[] {
  return tokens
    .filter((t) => !hasHighRisk(t))
    .map(scoreToken)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
