"use client";

import { Network, X } from "lucide-react";
import { useMemo } from "react";
import { useApi } from "@/hooks/use-api";
import { shortAddress } from "@/lib/format";
import type { Role, WalletEdge, WalletRoutesResponse } from "@/lib/intel/types";
import { Skeleton } from "../ui/skeleton";
import { Address, Note, Panel, ROLE_STYLE, RoleChips } from "./shared";

interface Props {
  chainId: string;
  tokenAddress: string;
  wallet: string;
  roles: Map<string, Role[]>;
  onSelect: (address: string) => void;
  onClose: () => void;
}

const other = (e: WalletEdge, wallet: string) => (e.from === wallet ? e.to : e.from);
const amountText = (e: WalletEdge) => (e.kind === "sol" ? `${e.amount.toFixed(e.amount < 1 ? 3 : 2)} SOL` : `${Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(e.amount)} tokens`);

function Graph({ wallet, edges, roles, onSelect }: { wallet: string; edges: WalletEdge[]; roles: Map<string, Role[]>; onSelect: (a: string) => void }) {
  const nodes = useMemo(() => {
    const weight = new Map<string, number>();
    for (const e of edges) weight.set(other(e, wallet), (weight.get(other(e, wallet)) ?? 0) + e.count);
    return [...weight.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([address]) => address);
  }, [edges, wallet]);
  const W = 420, H = 280, cx = W / 2, cy = H / 2, r = 105;
  const pos = new Map(nodes.map((a, i) => {
    const angle = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
    return [a, { x: cx + Math.cos(angle) * r * 1.35, y: cy + Math.sin(angle) * r }] as const;
  }));
  const fill = (a: string) => ROLE_STYLE[(roles.get(a) ?? [])[0] ?? "pool"].fill;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-lg bg-black/40" role="group" aria-label="Wallet connections graph">
      <defs>
        {(["sol", "token"] as const).map((k) => (
          <marker key={k} id={`arr-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 0L8 4L0 8z" fill={k === "sol" ? "#ff2d8a" : "#22e584"} />
          </marker>
        ))}
      </defs>
      {edges.filter((e) => pos.has(other(e, wallet))).map((e, i) => {
        const p = pos.get(other(e, wallet))!;
        const out = e.from === wallet;
        const [x1, y1, x2, y2] = out ? [cx, cy, p.x, p.y] : [p.x, p.y, cx, cy];
        // Shorten so the arrow head stops at the node edge.
        const len = Math.hypot(x2 - x1, y2 - y1) || 1;
        const k = 16 / len;
        const offset = e.kind === "sol" ? 3 : -3;
        const nx = (-(y2 - y1) / len) * offset, ny = ((x2 - x1) / len) * offset;
        return (
          <line key={i} x1={x1 + (x2 - x1) * (out ? 0.12 : k) + nx} y1={y1 + (y2 - y1) * (out ? 0.12 : k) + ny} x2={x2 - (x2 - x1) * (out ? k : 0.12) + nx} y2={y2 - (y2 - y1) * (out ? k : 0.12) + ny}
            stroke={e.kind === "sol" ? "#ff2d8a" : "#22e584"} strokeWidth={Math.min(3, 1 + Math.log2(e.count + 1) / 1.5)} strokeOpacity={0.85} markerEnd={`url(#arr-${e.kind})`}>
            <title>{`${shortAddress(e.from)} → ${shortAddress(e.to)}: ${amountText(e)} (${e.count}×)`}</title>
          </line>
        );
      })}
      <circle cx={cx} cy={cy} r={13} fill="#ff2d8a" stroke="#fff" strokeWidth={2} />
      <text x={cx} y={cy + 26} textAnchor="middle" fontSize="10" fill="#f6f2f5" fontFamily="monospace">{shortAddress(wallet)}</text>
      {nodes.map((a) => {
        const p = pos.get(a)!;
        return (
          <g key={a} className="cursor-pointer" onClick={() => onSelect(a)} role="button" tabIndex={0} aria-label={`Follow ${a}`} onKeyDown={(e) => e.key === "Enter" && onSelect(a)}>
            <circle cx={p.x} cy={p.y} r={10} fill={fill(a)} fillOpacity={0.9} stroke="#000" strokeWidth={1.5} />
            <text x={p.x} y={p.y + (p.y < cy ? -15 : 21)} textAnchor="middle" fontSize="9" fill="#d8d0d9" fontFamily="monospace">{shortAddress(a)}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function WalletRoutes({ chainId, tokenAddress, wallet, roles, onSelect, onClose }: Props) {
  const supported = chainId === "solana";
  const state = useApi<WalletRoutesResponse>(supported ? `/api/wallet/${chainId}/${encodeURIComponent(wallet)}?token=${encodeURIComponent(tokenAddress)}` : null);
  const { data, error, loading, reload } = state;
  const links = useMemo(() => {
    const seen = new Set<string>();
    for (const e of data?.edges ?? []) {
      const o = other(e, wallet);
      const r = roles.get(o);
      if (r?.some((x) => x !== "pool")) seen.add(o);
    }
    return [...seen];
  }, [data, roles, wallet]);

  return (
    <Panel
      className="border-neon/60"
      title={<span className="flex items-center gap-1.5"><Network className="h-4 w-4 text-neon" /> Wallet routes</span>}
      hint={<button type="button" onClick={onClose} aria-label="Close wallet routes" className="text-muted hover:text-foreground"><X className="h-4 w-4" /></button>}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Address chainId={chainId} address={wallet} />
        <RoleChips roles={roles.get(wallet)} />
      </div>
      {!supported ? (
        <Note>Wallet routes need transaction history, which is only wired up for Solana so far.</Note>
      ) : loading && !data ? (
        <Skeleton className="h-64" />
      ) : error && !data ? (
        <div className="py-3 text-center text-xs">
          <p className="text-down">{error}</p>
          <button type="button" onClick={reload} className="mt-2 text-neon hover:underline">Retry</button>
        </div>
      ) : data && !data.edges.length ? (
        <Note>No SOL transfers or movements of this token found in the wallet&apos;s last {data.scanned} transactions.</Note>
      ) : data ? (
        <div className="space-y-2.5">
          <p className="text-xs">
            {links.length ? (
              <span className="text-warn">
                Linked to {links.length} tracked wallet{links.length > 1 ? "s" : ""}: {links.map((l) => `${shortAddress(l)} (${(roles.get(l) ?? []).filter((r) => r !== "pool").join("/")})`).join(", ")}
              </span>
            ) : (
              <span className="text-muted">No link to a tracked dev, holder or trader found in this sample.</span>
            )}
          </p>
          <Graph wallet={wallet} edges={data.edges} roles={roles} onSelect={onSelect} />
          <p className="flex flex-wrap gap-x-3 text-[11px] text-muted">
            <span><span className="text-neon">━</span> SOL</span>
            <span><span className="text-up">━</span> token</span>
            {(["dev", "holder", "trader", "pool"] as const).map((r) => (
              <span key={r}><span style={{ color: ROLE_STYLE[r].fill }}>●</span> {ROLE_STYLE[r].label}</span>
            ))}
            <span>Click a node to follow it.</span>
          </p>
          <ul className="max-h-40 space-y-1 overflow-y-auto pr-1 text-xs thin-scroll">
            {data.edges.map((e, i) => {
              const o = other(e, wallet);
              return (
                <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded bg-surface px-2 py-1">
                  <span className="text-muted">{e.from === wallet ? "sent to" : "received from"}</span>
                  <button type="button" onClick={() => onSelect(o)} className="font-mono text-neon hover:underline">{shortAddress(o)}</button>
                  <RoleChips roles={roles.get(o)} />
                  <span className="ml-auto font-mono">{amountText(e)}{e.count > 1 ? ` ×${e.count}` : ""}</span>
                </li>
              );
            })}
          </ul>
          <p className="text-[11px] text-muted">
            Based on the wallet&apos;s last {data.scanned} transactions{data.failed ? ` (${data.failed} could not be read)` : ""}. Older links are not shown. A link shows two wallets moved funds, not that one person owns both.
          </p>
        </div>
      ) : null}
    </Panel>
  );
}
