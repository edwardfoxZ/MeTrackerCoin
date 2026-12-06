"use client";

import { RefreshCw } from "lucide-react";
import type { ApiState } from "@/hooks/use-api";
import type { Role, TradersResponse } from "@/lib/intel/types";
import { cn } from "@/lib/utils";
import { Skeleton } from "../ui/skeleton";
import { Address, Note, Panel, RoleChips, signedUsd } from "./shared";

interface Props {
  chainId: string;
  state: ApiState<TradersResponse>;
  roles: Map<string, Role[]>;
  selected: string | null;
  onSelect: (address: string) => void;
}

function span(from: number | null, to: number | null) {
  if (!from || !to) return "";
  const mins = Math.max(1, Math.round((to - from) / 60_000));
  return mins < 90 ? `${mins} min` : `${(mins / 60).toFixed(1)} h`;
}

export function TraderTracker({ chainId, state, roles, selected, onSelect }: Props) {
  const { data, error, loading, reload } = state;
  const sample = data?.sample;
  return (
    <Panel
      title="Trader tracker"
      hint={sample && sample.trades ? `${sample.trades} trades · ${sample.wallets} wallets · ${span(sample.from, sample.to)}` : undefined}
    >
      {loading && !data ? (
        <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div>
      ) : error && !data ? (
        <div className="py-4 text-center text-xs text-muted">
          <p className="text-down">{error}</p>
          <button type="button" onClick={reload} className="mt-2 inline-flex items-center gap-1 text-neon hover:underline">
            <RefreshCw className="h-3 w-3" /> Retry
          </button>
        </div>
      ) : !data?.traders.length ? (
        <Note>No wallet bought in the recent trades that this source returned, so there is no PnL to rank.</Note>
      ) : (
        <>
          <ol className="max-h-[27rem] space-y-1 overflow-y-auto pr-1 thin-scroll">
            {data.traders.map((t, i) => (
              <li key={t.address}>
                <button
                  type="button"
                  onClick={() => onSelect(t.address)}
                  aria-pressed={selected === t.address}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition",
                    selected === t.address ? "border-neon bg-neon/10" : "border-white/5 bg-surface hover:border-neon/50",
                  )}
                >
                  <span className="w-5 text-center font-mono text-[11px] text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Address chainId={chainId} address={t.address} />
                      <RoleChips roles={roles.get(t.address)} />
                    </span>
                    <span className="block text-[11px] text-muted">
                      bought {signedUsd(t.boughtUsd).slice(1)} · sold {signedUsd(t.soldUsd).slice(1)} · {t.trades} trades
                    </span>
                  </span>
                  <span className="text-right">
                    <span className={cn("block font-mono text-sm font-bold tabular-nums", t.totalPnlUsd >= 0 ? "text-up" : "text-down")}>{signedUsd(t.totalPnlUsd)}</span>
                    <span className="block text-[10px] text-muted" title="Realized profit from sells, plus the open position valued at the latest price">
                      {signedUsd(t.realizedUsd)} real.
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[11px] leading-snug text-muted">
            PnL counts only trades in this window, on an average-cost basis. A wallet that bought earlier is under-counted, and open positions are marked at the latest trade price. Click a wallet to see who it is linked to.
          </p>
        </>
      )}
    </Panel>
  );
}
