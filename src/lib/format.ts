const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function formatUsdCompact(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `$${compact.format(value)}`;
}

const SUBSCRIPT = "₀₁₂₃₄₅₆₇₈₉";

/** Memecoin prices have long runs of zeros: 0.000000123 -> $0.0₆123 */
export function formatPrice(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value === 0) return "$0";
  if (value >= 1) return `$${value.toLocaleString("en-US", { maximumFractionDigits: value >= 1000 ? 0 : 3 })}`;
  const [mantissa, exp] = value.toExponential(3).split("e");
  const zeros = -Number(exp) - 1;
  const digits = mantissa!.replace(".", "").replace(/0+$/, "") || "0";
  if (zeros < 4) return `$0.${"0".repeat(zeros)}${digits}`;
  const sub = String(zeros).split("").map((d) => SUBSCRIPT[Number(d)]).join("");
  return `$0.0${sub}${digits}`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const body = abs >= 1000 ? compact.format(abs) : abs.toFixed(1);
  return `${value > 0 ? "+" : value < 0 ? "-" : ""}${body}%`;
}

export function formatAge(createdAt: number | null | undefined, now = Date.now()): string {
  if (!createdAt) return "—";
  const mins = Math.max(0, Math.floor((now - createdAt) / 60_000));
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}

export const CHAIN_LABELS: Record<string, string> = {
  solana: "Solana",
  ethereum: "Ethereum",
  base: "Base",
  bsc: "BNB Chain",
  arbitrum: "Arbitrum",
  polygon: "Polygon",
  avalanche: "Avalanche",
  ton: "TON",
  sui: "Sui",
};

export const chainLabel = (id: string) => CHAIN_LABELS[id] ?? id.charAt(0).toUpperCase() + id.slice(1);

export const shortAddress = (a: string) => (a.length > 12 ? `${a.slice(0, 5)}…${a.slice(-4)}` : a);
