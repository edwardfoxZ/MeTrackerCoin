import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PriceChange({ value, className }: { value: number | null; className?: string }) {
  const tone = value == null || value === 0 ? "text-muted" : value > 0 ? "text-up" : "text-down";
  return (
    <span className={cn("font-mono font-semibold tabular-nums", tone, className)}>
      {value != null && value !== 0 && <span aria-hidden>{value > 0 ? "▲ " : "▼ "}</span>}
      {formatPercent(value)}
    </span>
  );
}
