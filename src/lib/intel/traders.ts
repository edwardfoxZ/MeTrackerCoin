import "server-only";
import { cachedJson } from "./http";
import type { TraderRow, TradersResponse } from "./types";

const GECKO_NETWORK: Record<string, string> = {
  solana: "solana", ethereum: "eth", bsc: "bsc", base: "base", arbitrum: "arbitrum", polygon: "polygon_pos", avalanche: "avax",
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number.parseFloat(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

export interface Trade {
  wallet: string;
  side: "buy" | "sell";
  /** Units of the token (not the quote asset). */
  amount: number;
  usd: number;
  at: number;
  tx: string;
}

/** GeckoTerminal pool trades -> trades of the pool's base token. `tokenAddress` picks which side is "the token". */
export function parseTrades(raw: unknown, tokenAddress: string): Trade[] {
  const wanted = tokenAddress.toLowerCase();
  const out: Trade[] = [];
  for (const item of Array.isArray(obj(raw).data) ? (obj(raw).data as unknown[]) : []) {
    const a = obj(obj(item).attributes);
    const wallet = typeof a.tx_from_address === "string" ? a.tx_from_address : null;
    const usd = num(a.volume_in_usd);
    const at = typeof a.block_timestamp === "string" ? Date.parse(a.block_timestamp) : NaN;
    if (!wallet || usd == null || usd <= 0 || !Number.isFinite(at)) continue;
    // The side that holds the token decides the direction: receiving it is a buy.
    const toToken = String(a.to_token_address ?? "").toLowerCase() === wanted;
    const fromToken = String(a.from_token_address ?? "").toLowerCase() === wanted;
    if (toToken === fromToken) continue;
    const amount = num(toToken ? a.to_token_amount : a.from_token_amount);
    if (amount == null || amount <= 0) continue;
    out.push({ wallet, side: toToken ? "buy" : "sell", amount, usd, at, tx: String(a.tx_hash ?? "") });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Per-wallet PnL on an average-cost basis, using only the trades in the sample. */
export function computeTraders(trades: Trade[], latestPriceUsd: number | null): TraderRow[] {
  const book = new Map<string, TraderRow & { qty: number; cost: number }>();
  for (const t of trades) {
    const row = book.get(t.wallet) ?? {
      address: t.wallet, trades: 0, buys: 0, sells: 0, boughtUsd: 0, soldUsd: 0, realizedUsd: 0, unrealizedUsd: 0,
      totalPnlUsd: 0, unmatchedSellUsd: 0, lastTradeAt: 0, qty: 0, cost: 0,
    };
    row.trades += 1;
    row.lastTradeAt = Math.max(row.lastTradeAt, t.at);
    if (t.side === "buy") {
      row.buys += 1;
      row.boughtUsd += t.usd;
      row.qty += t.amount;
      row.cost += t.usd;
    } else {
      row.sells += 1;
      row.soldUsd += t.usd;
      const matched = Math.min(t.amount, row.qty);
      const share = matched / t.amount;
      if (matched > 0) {
        const avg = row.cost / row.qty;
        row.realizedUsd += t.usd * share - avg * matched;
        row.qty -= matched;
        row.cost -= avg * matched;
      }
      row.unmatchedSellUsd += t.usd * (1 - share);
    }
    book.set(t.wallet, row);
  }
  return [...book.values()].map(({ qty, cost, ...row }) => {
    const unrealizedUsd = qty > 0 && latestPriceUsd != null ? qty * latestPriceUsd - cost : 0;
    return { ...row, unrealizedUsd, totalPnlUsd: row.realizedUsd + unrealizedUsd };
  });
}

export async function fetchTraders(chainId: string, tokenAddress: string, poolAddress: string): Promise<TradersResponse> {
  const network = GECKO_NETWORK[chainId];
  if (!network) return { traders: [], sample: { trades: 0, from: null, to: null, wallets: 0 }, latestPriceUsd: null };
  const raw = await cachedJson<unknown>(
    `gt:${chainId}:${poolAddress.toLowerCase()}`,
    `https://api.geckoterminal.com/api/v2/networks/${network}/pools/${encodeURIComponent(poolAddress)}/trades`,
    { ttl: 20_000, init: { headers: { accept: "application/json;version=20230302" } } },
  );
  const trades = parseTrades(raw, tokenAddress);
  const latest = trades.at(-1);
  const latestPriceUsd = latest ? latest.usd / latest.amount : null;
  // Ranked by total PnL; wallets whose only result is an unknown-cost sell have nothing to rank on.
  const traders = computeTraders(trades, latestPriceUsd)
    .filter((t) => t.boughtUsd > 0)
    .sort((a, b) => b.totalPnlUsd - a.totalPnlUsd)
    .slice(0, 50);
  return {
    traders,
    sample: { trades: trades.length, from: trades[0]?.at ?? null, to: latest?.at ?? null, wallets: new Set(trades.map((t) => t.wallet)).size },
    latestPriceUsd,
  };
}
