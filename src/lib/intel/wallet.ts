import "server-only";
import { cachedJson, SOLANA_ADDRESS } from "./http";
import type { WalletEdge, WalletRoutesResponse } from "./types";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

const MIN_SOL = 0.005;
const SIGNATURES = 20;

type RawEdge = Omit<WalletEdge, "count" | "lastAt"> & { at: number | null };

/** One parsed Solana transaction -> transfers touching `wallet`: SOL system transfers and `mint` balance changes. */
export function parseSolanaTx(tx: unknown, wallet: string, mint: string): RawEdge[] {
  const t = obj(tx);
  const meta = obj(t.meta);
  if (meta.err) return [];
  const at = num(t.blockTime) != null ? num(t.blockTime)! * 1000 : null;
  const edges: RawEdge[] = [];

  const instructions = [
    ...arr(obj(obj(t.transaction).message).instructions),
    ...arr(meta.innerInstructions).flatMap((i) => arr(obj(i).instructions)),
  ];
  for (const ix of instructions) {
    const parsed = obj(obj(ix).parsed);
    if (obj(ix).program !== "system" || parsed.type !== "transfer") continue;
    const info = obj(parsed.info);
    const lamports = num(info.lamports);
    const source = typeof info.source === "string" ? info.source : null;
    const destination = typeof info.destination === "string" ? info.destination : null;
    if (!source || !destination || lamports == null || (source !== wallet && destination !== wallet)) continue;
    const amount = lamports / 1e9;
    if (amount >= MIN_SOL) edges.push({ from: source, to: destination, kind: "sol", amount, at });
  }

  // Net change of the token per owner. The wallet's counterparties moved the opposite way.
  const deltas = new Map<string, number>();
  const apply = (rows: unknown[], sign: 1 | -1) => {
    for (const row of rows) {
      const b = obj(row);
      if (b.mint !== mint || typeof b.owner !== "string") continue;
      const ui = num(obj(b.uiTokenAmount).uiAmount) ?? Number.parseFloat(String(obj(b.uiTokenAmount).uiAmountString ?? "0"));
      if (Number.isFinite(ui)) deltas.set(b.owner, (deltas.get(b.owner) ?? 0) + sign * ui);
    }
  };
  apply(arr(meta.postTokenBalances), 1);
  apply(arr(meta.preTokenBalances), -1);
  const mine = deltas.get(wallet) ?? 0;
  if (Math.abs(mine) > 0) {
    for (const [owner, delta] of deltas) {
      if (owner === wallet || Math.sign(delta) === Math.sign(mine) || delta === 0) continue;
      const amount = Math.min(Math.abs(mine), Math.abs(delta));
      edges.push(mine > 0 ? { from: owner, to: wallet, kind: "token", amount, at } : { from: wallet, to: owner, kind: "token", amount, at });
    }
  }
  return edges;
}

export function mergeEdges(raw: RawEdge[]): WalletEdge[] {
  const merged = new Map<string, WalletEdge>();
  for (const e of raw) {
    const key = `${e.from}>${e.to}:${e.kind}`;
    const cur = merged.get(key);
    if (cur) {
      cur.amount += e.amount;
      cur.count += 1;
      cur.lastAt = Math.max(cur.lastAt ?? 0, e.at ?? 0) || null;
    } else merged.set(key, { from: e.from, to: e.to, kind: e.kind, amount: e.amount, count: 1, lastAt: e.at });
  }
  return [...merged.values()].sort((a, b) => b.count - a.count || b.amount - a.amount).slice(0, 40);
}

const rpcUrl = () => process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

async function rpc<T>(method: string, params: unknown[], ttl: number): Promise<T> {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const res = await cachedJson<{ result?: T; error?: { message?: string } }>(`rpc:${method}:${body}`, rpcUrl(), {
    ttl, timeout: 12_000, init: { method: "POST", headers: { "content-type": "application/json" }, body },
  });
  if (res.error || res.result === undefined) throw new Error(res.error?.message ?? "RPC error");
  return res.result;
}

/** Who a Solana wallet recently exchanged SOL and the token with. Reads its latest transactions only. */
export async function fetchWalletRoutes(wallet: string, mint: string): Promise<WalletRoutesResponse> {
  if (!SOLANA_ADDRESS.test(wallet) || !SOLANA_ADDRESS.test(mint)) throw new Error("Invalid address.");
  const sigs = await rpc<{ signature: string; err: unknown }[]>("getSignaturesForAddress", [wallet, { limit: SIGNATURES }], 60_000);
  const todo = sigs.filter((s) => !s.err).map((s) => s.signature);
  const raw: RawEdge[] = [];
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const sig = todo[next++]!;
      try {
        const tx = await rpc<unknown>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }], 600_000);
        raw.push(...parseSolanaTx(tx, wallet, mint));
      } catch {
        failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return { wallet, edges: mergeEdges(raw), scanned: todo.length, failed };
}
