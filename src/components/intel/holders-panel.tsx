"use client";

import { useState } from "react";
import type { ApiState } from "@/hooks/use-api";
import type { Role, TokenIntel } from "@/lib/intel/types";
import { cn } from "@/lib/utils";
import { Skeleton } from "../ui/skeleton";
import { Address, Note, Panel, RoleChips } from "./shared";

const COUNTS = [5, 10, 20, 50] as const;

interface Props {
  chainId: string;
  state: ApiState<TokenIntel>;
  roles: Map<string, Role[]>;
  selected: string | null;
  onSelect: (address: string) => void;
  demo: boolean;
}

export function DevPanel({ chainId, state, roles, selected, onSelect, demo }: Props) {
  const dev = state.data?.dev;
  return (
    <Panel title="Dev of the token">
      {demo ? <Note>Not available for demo tokens.</Note> : state.loading && !state.data ? (
        <Skeleton className="h-10" />
      ) : !dev ? (
        <Note>The data source did not report a creator wallet.</Note>
      ) : (
        <button
          type="button"
          onClick={() => onSelect(dev.address)}
          className={cn("flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left", selected === dev.address ? "border-neon bg-neon/10" : "border-white/5 bg-surface hover:border-neon/50")}
        >
          <span className="flex flex-wrap items-center gap-1.5">
            <Address chainId={chainId} address={dev.address} />
            <RoleChips roles={roles.get(dev.address)} />
          </span>
          <span className="text-right font-mono text-sm">
            {dev.holdPct == null ? <span className="text-xs text-muted">not in top holders</span> : <>{dev.holdPct.toFixed(2)}%<span className="block text-[10px] text-muted">of supply</span></>}
          </span>
        </button>
      )}
    </Panel>
  );
}

export function HoldersPanel({ chainId, state, roles, selected, onSelect, demo }: Props) {
  const [count, setCount] = useState<number>(10);
  const intel = state.data;
  const rows = intel?.holders ?? [];
  // The count applies to wallets. Pool rows are shown in between but never count toward it.
  let wallets = 0;
  const shown = rows.filter((h) => h.isPool ? wallets < count : ++wallets <= count);
  const counted = shown.filter((h) => !h.isPool);
  const share = counted.reduce((s, h) => s + h.pct, 0);
  const max = Math.max(1, ...shown.map((h) => h.pct));

  return (
    <Panel
      title="Top holders"
      hint={
        <label className="inline-flex items-center gap-1.5">
          Show
          <select
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            aria-label="Number of holders to show"
            className="rounded border border-neon/30 bg-background px-1 py-0.5 text-xs text-foreground"
          >
            {COUNTS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      }
    >
      {demo ? <Note>Not available for demo tokens.</Note> : state.loading && !intel ? (
        <div className="space-y-1.5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-8" />)}</div>
      ) : state.error && !intel ? (
        <p className="py-3 text-center text-xs text-down">{state.error}</p>
      ) : !intel?.available ? (
        <Note>{intel?.reason ?? "No holder data for this token."}</Note>
      ) : !rows.length ? (
        <Note>The provider returned no holder list.</Note>
      ) : (
        <>
          <p className="mb-2 text-xs">
            Top {counted.length} wallets hold <strong className={cn("font-mono", share >= 50 ? "text-down" : share >= 30 ? "text-warn" : "text-foreground")}>{share.toFixed(1)}%</strong>
            <span className="text-muted"> (pools excluded)</span>
            {intel.totalHolders != null && <span className="text-muted"> · {intel.totalHolders.toLocaleString("en-US")} holders</span>}
          </p>
          <ol className="max-h-72 space-y-1 overflow-y-auto pr-1 thin-scroll">
            {shown.map((h, i) => (
              <li key={h.address}>
                <button
                  type="button"
                  onClick={() => !h.isPool && onSelect(h.address)}
                  disabled={h.isPool}
                  className={cn("relative flex w-full items-center gap-2 overflow-hidden rounded-lg border px-2 py-1.5 text-left", selected === h.address ? "border-neon" : "border-white/5", h.isPool ? "opacity-60" : "hover:border-neon/50")}
                >
                  <span aria-hidden className="absolute inset-y-0 left-0 bg-neon/10" style={{ width: `${(h.pct / max) * 100}%` }} />
                  <span className="relative w-5 text-center font-mono text-[11px] text-muted">{i + 1}</span>
                  <span className="relative flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    <Address chainId={chainId} address={h.address} />
                    <RoleChips roles={roles.get(h.address)} />
                    {h.insider && <span className="rounded border border-down/40 bg-down/10 px-1 text-[10px] text-down">Insider</span>}
                    {h.tag && h.tag !== "Pool" && <span className="rounded border border-white/15 px-1 text-[10px] text-muted">{h.tag}</span>}
                  </span>
                  <span className="relative font-mono text-sm tabular-nums">{h.pct.toFixed(2)}%</span>
                </button>
              </li>
            ))}
          </ol>
          {count > counted.length && (
            <p className="mt-2 text-[11px] text-muted">{intel.provider === "rugcheck" ? "RugCheck" : "GoPlus"} returned {rows.length} holders in total; that is as deep as this free source goes.</p>
          )}
        </>
      )}
    </Panel>
  );
}
