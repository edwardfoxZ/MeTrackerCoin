import { ShieldAlert, TriangleAlert } from "lucide-react";
import type { RiskFlag } from "@/lib/risk";
import { cn } from "@/lib/utils";

export function RiskBadges({ flags, max = flags.length }: { flags: RiskFlag[]; max?: number }) {
  if (!flags.length) return null;
  const hidden = flags.length - max;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {flags.slice(0, max).map((f) => {
        const Icon = f.level === "high" ? ShieldAlert : TriangleAlert;
        return (
          <span
            key={f.id}
            title={f.detail}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
              f.level === "high" ? "border-down/50 bg-down/15 text-down" : "border-warn/40 bg-warn/10 text-warn",
            )}
          >
            <Icon aria-hidden className="h-3 w-3" />
            {f.label}
          </span>
        );
      })}
      {hidden > 0 && <span className="text-[11px] text-muted">+{hidden}</span>}
    </span>
  );
}
