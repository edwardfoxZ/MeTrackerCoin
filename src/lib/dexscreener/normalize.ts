import { tokenKey } from "../seeds";
import type { Token } from "../types";
import type { DexPair } from "./schema";

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number.parseFloat(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/** Only http(s) links from third-party data are ever rendered. */
export function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function socialUrl(s: { platform?: string; type?: string; url?: string; handle?: string }) {
  const platform = (s.platform ?? s.type ?? "link").toLowerCase();
  let url = safeUrl(s.url) ?? safeUrl(s.handle);
  if (!url && s.handle) {
    const handle = encodeURIComponent(s.handle.replace(/^@/, ""));
    if (platform === "twitter" || platform === "x") url = `https://x.com/${handle}`;
    if (platform === "telegram") url = `https://t.me/${handle}`;
  }
  return url ? { platform, url } : null;
}

/** Prefer pools that actually trade, then the deepest. Guards against idle pools with inflated liquidity. */
function mainPool(pairs: DexPair[]): DexPair {
  const active = pairs.filter((p) => (p.volume?.h24 ?? 0) >= 1_000);
  return [...(active.length ? active : pairs)].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0]!;
}

/** Collapses many pools into one Token per (chain, base token), keeping first-seen order. */
export function pairsToTokens(pairs: DexPair[], curatedKeys: ReadonlySet<string> = new Set()): Token[] {
  const groups = new Map<string, DexPair[]>();
  for (const pair of pairs) {
    const chain = pair.chainId;
    const address = pair.baseToken?.address;
    if (!chain || !address || !pair.pairAddress) continue;
    const key = tokenKey(chain, address);
    const group = groups.get(key);
    if (group) group.push(pair);
    else groups.set(key, [pair]);
  }

  return [...groups.entries()].map(([key, pools]) => {
    const p = mainPool(pools);
    const chainId = p.chainId!;
    const address = p.baseToken!.address!;
    const created = pools.map((x) => num(x.pairCreatedAt)).filter((x): x is number => x != null && x > 0);
    const info = pools.find((x) => x.info?.imageUrl)?.info ?? p.info;
    return {
      id: `${chainId}:${address}`,
      chainId,
      address,
      pairAddress: p.pairAddress!,
      dexId: p.dexId ?? "unknown",
      name: p.baseToken?.name || "Unknown token",
      symbol: p.baseToken?.symbol || "???",
      logoUrl: safeUrl(info?.imageUrl),
      priceUsd: num(p.priceUsd),
      priceChange: {
        m5: num(p.priceChange?.m5),
        h1: num(p.priceChange?.h1),
        h6: num(p.priceChange?.h6),
        h24: num(p.priceChange?.h24),
      },
      marketCap: num(p.marketCap),
      fdv: num(p.fdv),
      liquidityUsd: num(p.liquidity?.usd),
      volume24h: num(p.volume?.h24),
      buys24h: num(p.txns?.h24?.buys),
      sells24h: num(p.txns?.h24?.sells),
      pairCreatedAt: created.length ? Math.min(...created) : null,
      url: safeUrl(p.url) ?? `https://dexscreener.com/${encodeURIComponent(chainId)}/${encodeURIComponent(p.pairAddress!)}`,
      websites: (info?.websites ?? []).map((w) => safeUrl(w.url)).filter((u): u is string => !!u),
      socials: (info?.socials ?? []).map(socialUrl).filter((s): s is { platform: string; url: string } => !!s),
      boosts: Math.max(0, ...pools.map((x) => x.boosts?.active ?? 0)),
      curated: curatedKeys.has(key),
    };
  });
}
