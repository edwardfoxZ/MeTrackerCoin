import type { Credibility, CredibilityFactor, TokenIntel } from "./intel/types";
import type { Token } from "./types";

/**
 * The scoring rules. Edit WEIGHTS and the thresholds below to change what "credible" means.
 * Factors without data are left out and the score is scaled over the rest.
 */
export const WEIGHTS = { liquidity: 20, age: 10, mint: 10, freeze: 10, concentration: 15, dev: 10, insiders: 10, providerRisks: 15 } as const;
export const MIN_COVERAGE = 0.5;

const lerp = (value: number, bad: number, good: number) => Math.min(1, Math.max(0, (value - bad) / (good - bad)));
const usd = (v: number) => `$${Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v)}`;

export function assessCredibility(token: Token, intel: TokenIntel | null, now = Date.now()): Credibility {
  const factors: CredibilityFactor[] = [];
  const add = (id: keyof typeof WEIGHTS, label: string, ratio: number | null, note: string) =>
    factors.push({ id, label, max: WEIGHTS[id], points: ratio == null ? null : Math.round(ratio * WEIGHTS[id] * 10) / 10, note });

  const liq = token.liquidityUsd;
  // Log scale between $10K (nothing) and $250K (full).
  add("liquidity", "Liquidity depth", liq == null ? null : lerp(Math.log10(Math.max(liq, 1)), 4, Math.log10(250_000)), liq == null ? "No liquidity reported." : `${usd(liq)} in the main pool.`);

  const ageDays = token.pairCreatedAt ? (now - token.pairCreatedAt) / 86_400_000 : null;
  add("age", "Pool age", ageDays == null ? null : lerp(ageDays, 1, 30), ageDays == null ? "Age unknown." : ageDays < 1 ? "Under a day old." : `${Math.floor(ageDays)} days old.`);

  const i = intel?.available ? intel : null;
  add("mint", "Supply can't be minted", i?.mintAuthorityActive == null ? null : i.mintAuthorityActive ? 0 : 1, i?.mintAuthorityActive == null ? "Not reported." : i.mintAuthorityActive ? "Mint authority or minting is active." : "No mint authority.");
  add("freeze", "Wallets can't be frozen", i?.freezeAuthorityActive == null ? null : i.freezeAuthorityActive ? 0 : 1, i?.freezeAuthorityActive == null ? "Not reported for this chain." : i.freezeAuthorityActive ? "Freeze authority is active." : "No freeze authority.");

  const counted = i?.holders.filter((h) => !h.isPool) ?? [];
  const top10 = counted.slice(0, 10).reduce((sum, h) => sum + h.pct, 0);
  add("concentration", "Top-10 holder share", i && counted.length >= 3 ? lerp(top10, 60, 20) : null, i && counted.length >= 3 ? `Top 10 wallets hold ${top10.toFixed(1)}% (pools excluded).` : "Holder list not available.");

  const devPct = i?.dev ? (i.dev.holdPct ?? (i.holders.length ? 0 : null)) : null;
  add("dev", "Dev holdings", devPct == null ? null : lerp(devPct, 15, 2), devPct == null ? "Dev wallet not identified." : `Dev wallet holds ${devPct.toFixed(1)}% (0 if outside the top holders).`);

  add("insiders", "No insider wallets", i?.insiderWallets == null ? null : lerp(i.insiderWallets, 5, 0), i?.insiderWallets == null ? "Not reported." : `${i.insiderWallets} insider-linked wallet(s) flagged.`);

  const danger = i?.risks.filter((r) => r.level === "danger").length ?? 0;
  const warn = i?.risks.filter((r) => r.level === "warn").length ?? 0;
  add("providerRisks", "Third-party risk flags", i ? lerp(danger * 3 + warn, 6, 0) : null, i ? `${danger} danger, ${warn} warning flag(s) from ${i.provider}.` : "No security provider data.");

  const known = factors.filter((f) => f.points != null);
  const total = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
  const coverage = known.reduce((sum, f) => sum + f.max, 0) / total;
  const raw = known.length ? (known.reduce((sum, f) => sum + f.points!, 0) / known.reduce((sum, f) => sum + f.max, 0)) * 100 : null;

  let capped: string | null = null;
  let score = raw == null ? null : Math.round(raw);
  if (score != null && (i?.honeypot || i?.rugged)) {
    capped = i.honeypot ? "Capped at 10: reported as a honeypot." : "Capped at 10: reported as rugged.";
    score = Math.min(score, 10);
  }
  if (coverage < MIN_COVERAGE) score = null;

  return { score, coverage, factors, capped, verdict: score == null ? "Unrated" : score >= 75 ? "Credible-looking" : score >= 50 ? "Mixed" : "Weak" };
}
