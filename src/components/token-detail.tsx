"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useMemo, useState } from "react";
import { useApi } from "@/hooks/use-api";
import { chainLabel, formatAge, formatPrice, formatUsdCompact, shortAddress } from "@/lib/format";
import { assessCredibility } from "@/lib/credibility";
import type { Role, TokenIntel, TradersResponse } from "@/lib/intel/types";
import { assessRisk } from "@/lib/risk";
import type { Token, TokenResponse } from "@/lib/types";
import { AgentChat } from "./intel/agent-chat";
import { AiCheck } from "./intel/ai-check";
import { CredibilityCard } from "./intel/credibility-card";
import { DevPanel, HoldersPanel } from "./intel/holders-panel";
import { TraderTracker } from "./intel/trader-tracker";
import { WalletRoutes } from "./intel/wallet-routes";
import { PriceChange } from "./price-change";
import { RiskBadges } from "./risk-badges";
import { CuratedMark } from "./token-card";
import { TokenLogo } from "./token-logo";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Skeleton } from "./ui/skeleton";

export interface TokenRef {
  chainId: string;
  address: string;
}

export function chartEmbedUrl(token: Pick<Token, "chainId" | "pairAddress">) {
  const params = "embed=1&theme=dark&chartTheme=dark&trades=0&info=0";
  return `https://dexscreener.com/${encodeURIComponent(token.chainId)}/${encodeURIComponent(token.pairAddress)}?${params}`;
}

function Chart({ token, demo }: { token: Token; demo: boolean }) {
  const [loaded, setLoaded] = useState(false);
  if (demo) {
    return (
      <div className="grid h-52 place-items-center rounded-xl border border-dashed border-neon/30 text-sm text-muted">
        Live charts are not available for demo tokens.
      </div>
    );
  }
  return (
    <div className="relative h-[24rem] overflow-hidden rounded-xl border border-neon/25 bg-black sm:h-[30rem] xl:h-[34rem]">
      {!loaded && <Skeleton className="absolute inset-0 rounded-none" />}
      <iframe
        title={`${token.symbol} price chart from DexScreener`}
        src={chartEmbedUrl(token)}
        onLoad={() => setLoaded(true)}
        sandbox="allow-scripts allow-same-origin allow-popups"
        className="absolute inset-0 h-full w-full border-0"
      />
    </div>
  );
}

function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={address}
      aria-label="Copy token address"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(address);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          window.prompt("Copy the address:", address);
        }
      }}
      className="inline-flex items-center gap-1.5 rounded-md bg-white/5 px-2 py-1 font-mono text-xs text-muted hover:text-foreground"
    >
      {shortAddress(address)}
      {copied ? <Check className="h-3.5 w-3.5 text-up" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

function Body({ token, demo, stale }: { token: Token; demo: boolean; stale: boolean }) {
  const flags = assessRisk(token);
  const intel = useApi<TokenIntel>(demo ? null : `/api/intel/${encodeURIComponent(token.chainId)}/${encodeURIComponent(token.address)}`, 120_000);
  const traders = useApi<TradersResponse>(
    demo ? null : `/api/traders/${encodeURIComponent(token.chainId)}/${encodeURIComponent(token.pairAddress)}?token=${encodeURIComponent(token.address)}`,
    30_000,
  );
  const ai = useApi<{ configured: boolean }>("/api/ai");
  const [wallet, setWallet] = useState<string | null>(null);
  const credibility = useMemo(() => assessCredibility(token, intel.data), [token, intel.data]);

  // Which known role(s) each wallet has, so a wallet seen in several places is easy to spot.
  const roles = useMemo(() => {
    const map = new Map<string, Role[]>();
    const add = (address: string | undefined, role: Role) => {
      if (!address) return;
      const list = map.get(address) ?? [];
      if (!list.includes(role)) map.set(address, [...list, role]);
    };
    add(intel.data?.dev?.address, "dev");
    for (const h of intel.data?.holders ?? []) add(h.address, h.isPool ? "pool" : "holder");
    for (const t of traders.data?.traders ?? []) add(t.address, "trader");
    return map;
  }, [intel.data, traders.data]);

  const stats: [string, React.ReactNode][] = [
    ["Market cap", formatUsdCompact(token.marketCap)],
    ["FDV", formatUsdCompact(token.fdv)],
    ["Liquidity", formatUsdCompact(token.liquidityUsd)],
    ["Volume 24h", formatUsdCompact(token.volume24h)],
    ["Buys / sells 24h", token.buys24h == null ? "—" : `${token.buys24h.toLocaleString("en-US")} / ${token.sells24h?.toLocaleString("en-US") ?? "—"}`],
    ["Pool age", formatAge(token.pairCreatedAt)],
    ["DEX", token.dexId],
    ["Chain", chainLabel(token.chainId)],
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pr-10">
        <div className="flex items-center gap-3">
          <TokenLogo src={token.logoUrl} symbol={token.symbol} className="h-14 w-14" />
          <div className="min-w-0">
            <DialogTitle className="flex items-center gap-2 text-2xl font-bold">
              <span className="truncate">{token.symbol}</span>
              <CuratedMark show={token.curated} />
            </DialogTitle>
            <DialogDescription className="truncate text-sm text-muted">
              {token.name} · {chainLabel(token.chainId)}
            </DialogDescription>
          </div>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="font-mono text-3xl font-bold">{formatPrice(token.priceUsd)}</span>
          {(["m5", "h1", "h6", "h24"] as const).map((k) => (
            <span key={k} className="text-sm">
              <span className="mr-1 text-xs uppercase text-muted">{k.slice(1) + k[0]}</span>
              <PriceChange value={token.priceChange[k]} />
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <CopyAddress address={token.address} />
          {!demo && (
            <Button variant="outline" size="sm" asChild>
              <a href={token.url} target="_blank" rel="noopener noreferrer">
                DexScreener <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          )}
          {[...token.websites.slice(0, 2).map((url) => ({ platform: "website", url })), ...token.socials.slice(0, 3)].map((l) => (
            <Button key={l.url} variant="ghost" size="sm" asChild>
              <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" title={l.url} className="capitalize">
                {l.platform} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          ))}
        </div>
      </div>
      {stale && <p className="text-xs text-warn">Could not refresh. Showing the figures from when the list loaded.</p>}

      <AiCheck chainId={token.chainId} address={token.address} credibility={credibility} aiConfigured={ai.data?.configured ?? null} disabled={demo} />

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,0.85fr)]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-0 lg:self-start">
          <Chart key={token.id} token={token} demo={demo} />

          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {stats.map(([label, value]) => (
              <div key={label} className="rounded-lg border border-white/5 bg-background p-2.5">
                <dt className="text-[10px] uppercase tracking-wider text-muted">{label}</dt>
                <dd className="mt-0.5 truncate font-mono text-sm">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="rounded-xl border border-warn/25 bg-warn/5 p-3">
            <h3 className="mb-2 text-sm font-semibold">Risk check</h3>
            {flags.length ? (
              <ul className="space-y-1.5">
                {flags.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <RiskBadges flags={[f]} />
                    {f.detail}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">None of the basic heuristics fired.</p>
            )}
            <p className="mt-2 text-xs text-muted">
              These checks do not verify locker legitimacy, unlock dates, hidden transfer restrictions or who really owns each wallet. No flags does not mean safe.
            </p>
          </div>
        </div>

        <div className="min-w-0 space-y-3">
          {wallet && (
            <WalletRoutes key={wallet} chainId={token.chainId} tokenAddress={token.address} wallet={wallet} roles={roles} onSelect={setWallet} onClose={() => setWallet(null)} />
          )}
          {demo ? (
            <p className="rounded-xl border border-dashed border-neon/30 p-6 text-center text-sm text-muted">Trader data is not available for demo tokens.</p>
          ) : (
            <TraderTracker chainId={token.chainId} state={traders} roles={roles} selected={wallet} onSelect={setWallet} />
          )}
        </div>

        <div className="min-w-0 space-y-3 lg:col-span-2 xl:col-span-1">
          <DevPanel chainId={token.chainId} state={intel} roles={roles} selected={wallet} onSelect={setWallet} demo={demo} />
          <HoldersPanel chainId={token.chainId} state={intel} roles={roles} selected={wallet} onSelect={setWallet} demo={demo} />
          <CredibilityCard credibility={credibility} loading={intel.loading} />
        </div>
      </div>

      {!demo && <AgentChat chainId={token.chainId} address={token.address} wallet={wallet} onClearWallet={() => setWallet(null)} aiConfigured={ai.data?.configured ?? null} />}
    </div>
  );
}

export function TokenDetail({ selected, initial, demo, onClose }: { selected: TokenRef | null; initial: Token | null; demo: boolean; onClose: () => void }) {
  const url = selected
    ? `/api/token/${encodeURIComponent(selected.chainId)}/${encodeURIComponent(selected.address)}${demo ? "?demo=1" : ""}`
    : null;
  const { data, error, reload } = useApi<TokenResponse>(url, 30_000);
  // Keep the card's token while refreshing so the chart does not reload with a different pool.
  const fresh = data?.token;
  const token = fresh && initial ? { ...fresh, pairAddress: initial.pairAddress, topHolderPct: fresh.topHolderPct ?? initial.topHolderPct } : (fresh ?? initial);

  return (
    <Dialog open={!!selected} onOpenChange={(open) => !open && onClose()}>
      {/* Focus the dialog, not the chart iframe, which would swallow Escape. */}
      <DialogContent
        side="full"
        tabIndex={-1}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
      >
        {token ? (
          <Body key={token.id} token={token} demo={demo || data?.source === "mock"} stale={!!error} />
        ) : (
          <div className="space-y-4">
            <DialogTitle className="text-lg font-bold">{error ? "Token unavailable" : "Loading token…"}</DialogTitle>
            <DialogDescription className="text-sm text-muted">{error ?? "Fetching the latest pool data."}</DialogDescription>
            {error ? <Button onClick={reload}>Retry</Button> : <Skeleton className="h-72" />}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
