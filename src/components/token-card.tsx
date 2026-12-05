import { BadgeCheck, Clock, Droplet, Rocket } from "lucide-react";
import { chainLabel, formatAge, formatPrice, formatUsdCompact } from "@/lib/format";
import { assessRisk } from "@/lib/risk";
import type { Token } from "@/lib/types";
import { PriceChange } from "./price-change";
import { AnimatedPrice } from "./animated-price";
import { RiskBadges } from "./risk-badges";
import { Sparkline } from "./sparkline";
import { TokenLogo } from "./token-logo";

export function CuratedMark({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span title="On this app's list of long-running memecoins. Not an audit or endorsement." className="shrink-0">
      <BadgeCheck aria-label="Curated token" className="h-4 w-4 text-sky-400" />
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-[10px] uppercase tracking-wider text-muted">{label}</span>
      <span className="block truncate font-mono text-[13px] tabular-nums">{value}</span>
    </span>
  );
}

export function TokenCard({ token, onSelect }: { token: Token; onSelect: (t: Token) => void }) {
  const flags = assessRisk(token);
  return (
    <button
      type="button"
      onClick={() => onSelect(token)}
      className="group flex h-full w-full flex-col gap-3 rounded-2xl border border-neon/20 bg-gradient-to-b from-surface to-[#0d0b0e] p-3.5 text-left transition duration-200 hover:-translate-y-0.5 hover:border-neon hover:shadow-neon focus-visible:border-neon focus-visible:shadow-neon focus-visible:outline-none"
    >
      <span className="flex items-start justify-between gap-2">
        <TokenLogo src={token.logoUrl} symbol={token.symbol} />
        <Sparkline change={token.priceChange} className="h-10 w-24 shrink opacity-80 group-hover:opacity-100" />
      </span>

      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-lg font-bold leading-tight">{token.symbol}</span>
          <CuratedMark show={token.curated} />
          <span className="ml-auto shrink-0 rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted">
            {chainLabel(token.chainId)}
          </span>
        </span>
        <span className="block truncate text-xs text-muted">{token.name}</span>
      </span>

      <span className="flex flex-wrap items-baseline gap-x-2">
        <AnimatedPrice value={token.priceUsd} className="font-mono text-xl font-bold tabular-nums" />
        <PriceChange value={token.priceChange.h24} className="text-sm" />
      </span>

      <span className="grid grid-cols-3 gap-2 border-t border-white/5 pt-2.5">
        <Stat label="MCap" value={formatUsdCompact(token.marketCap)} />
        <Stat label="Liq" value={formatUsdCompact(token.liquidityUsd)} />
        <Stat label="Age" value={formatAge(token.pairCreatedAt)} />
      </span>

      <span className="mt-auto flex min-h-[22px] flex-wrap items-center gap-1">
        <RiskBadges flags={flags} max={2} />
        {token.boosts > 0 && (
          <span title="The project paid for visibility on DexScreener." className="inline-flex items-center gap-1 rounded-md bg-neon/15 px-1.5 py-0.5 text-[11px] font-medium text-neon">
            <Rocket aria-hidden className="h-3 w-3" />
            Boosted (paid)
          </span>
        )}
        {!flags.length && !token.boosts && <span className="text-[11px] text-muted">Vol {formatUsdCompact(token.volume24h)}</span>}
      </span>
    </button>
  );
}

export function MatchCard({ token, score, reasons, onSelect }: { token: Token; score: number; reasons: string[]; onSelect: (t: Token) => void }) {
  const flags = assessRisk(token);
  return (
    <button
      type="button"
      onClick={() => onSelect(token)}
      className="flex h-full w-full flex-col gap-2.5 rounded-2xl border border-neon/25 bg-surface/90 p-3.5 text-left backdrop-blur transition hover:border-neon hover:shadow-neon focus-visible:border-neon focus-visible:shadow-neon focus-visible:outline-none"
    >
      <span className="flex items-center gap-3">
        <TokenLogo src={token.logoUrl} symbol={token.symbol} className="h-14 w-14" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-bold">{token.symbol}</span>
            <CuratedMark show={token.curated} />
          </span>
          <span className="block truncate text-xs text-muted">{token.name}</span>
        </span>
        <span title="Heuristic match score out of 100" className="self-start rounded-md border border-neon/40 bg-neon/10 px-1.5 py-0.5 font-mono text-xs font-bold text-neon">
          {score}
        </span>
      </span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        <AnimatedPrice value={token.priceUsd} className="font-mono text-lg font-bold tabular-nums" />
        <PriceChange value={token.priceChange.h24} className="text-sm" />
      </span>
      <span className="flex items-center justify-between text-xs text-muted">
        <span className="flex items-center gap-1" title="Liquidity">
          <Droplet aria-label="Liquidity" className="h-3.5 w-3.5" />
          {formatUsdCompact(token.liquidityUsd)}
        </span>
        <span title="Market cap">MC {formatUsdCompact(token.marketCap)}</span>
        <span className="flex items-center gap-1" title="Pool age">
          <Clock aria-label="Age" className="h-3.5 w-3.5" />
          {formatAge(token.pairCreatedAt)}
        </span>
      </span>
      <span className="flex min-h-[22px] flex-wrap items-center gap-1">
        {flags.length ? (
          <RiskBadges flags={flags} max={2} />
        ) : (
          reasons.map((r) => (
            <span key={r} className="rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] text-muted">
              {r}
            </span>
          ))
        )}
      </span>
    </button>
  );
}
