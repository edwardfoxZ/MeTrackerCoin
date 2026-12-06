"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { shortAddress } from "@/lib/format";
import type { Role } from "@/lib/intel/types";
import { cn } from "@/lib/utils";

const EXPLORERS: Record<string, string> = {
  solana: "https://solscan.io/account/",
  ethereum: "https://etherscan.io/address/",
  base: "https://basescan.org/address/",
  bsc: "https://bscscan.com/address/",
  arbitrum: "https://arbiscan.io/address/",
  polygon: "https://polygonscan.com/address/",
  avalanche: "https://snowtrace.io/address/",
};

export const explorerUrl = (chainId: string, address: string) => (EXPLORERS[chainId] ? EXPLORERS[chainId] + encodeURIComponent(address) : null);

export function signedUsd(v: number): string {
  const body = Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: Math.abs(v) < 1000 ? 0 : 1 }).format(Math.abs(v));
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}$${body}`;
}

export const ROLE_STYLE: Record<Role, { label: string; chip: string; fill: string }> = {
  dev: { label: "Dev", chip: "border-warn/50 bg-warn/15 text-warn", fill: "#ffb020" },
  holder: { label: "Holder", chip: "border-sky-400/40 bg-sky-400/10 text-sky-300", fill: "#38bdf8" },
  trader: { label: "Trader", chip: "border-up/40 bg-up/10 text-up", fill: "#22e584" },
  pool: { label: "Pool", chip: "border-white/20 bg-white/5 text-muted", fill: "#8a8190" },
};

export function RoleChips({ roles }: { roles: Role[] | undefined }) {
  if (!roles?.length) return null;
  return (
    <span className="inline-flex gap-1">
      {roles.map((r) => (
        <span key={r} className={cn("rounded border px-1 text-[10px] font-medium", ROLE_STYLE[r].chip)}>
          {ROLE_STYLE[r].label}
        </span>
      ))}
    </span>
  );
}

/** A wallet address with copy and explorer links. */
export function Address({ chainId, address, className }: { chainId: string; address: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const url = explorerUrl(chainId, address);
  return (
    <span className={cn("inline-flex items-center gap-1 font-mono text-xs", className)}>
      <span title={address}>{shortAddress(address)}</span>
      <button
        type="button"
        aria-label="Copy address"
        className="text-muted hover:text-foreground"
        onClick={async (e) => {
          e.stopPropagation();
          try {
            await navigator.clipboard.writeText(address);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          } catch {
            window.prompt("Copy the address:", address);
          }
        }}
      >
        {copied ? <Check className="h-3 w-3 text-up" /> : <Copy className="h-3 w-3" />}
      </button>
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Open in block explorer" className="text-muted hover:text-foreground" onClick={(e) => e.stopPropagation()}>
          <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </span>
  );
}

export function Panel({ title, hint, children, className }: { title: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-xl border border-neon/25 bg-background/60 p-3", className)}>
      <header className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-sm font-bold">{title}</h3>
        {hint && <span className="text-[11px] text-muted">{hint}</span>}
      </header>
      {children}
    </section>
  );
}

export const Note = ({ children }: { children: React.ReactNode }) => <p className="py-4 text-center text-xs text-muted">{children}</p>;
