import "server-only";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Token } from "../types";
import type { MatchEngine, SignalProvider } from "./types";

const execFileAsync = promisify(execFile);
const TTL = 45_000;
const CHAINS: Record<string, string> = {
  solana: "sol", ethereum: "eth", bsc: "bsc", base: "base",
  arbitrum: "arbitrum", avalanche: "avalanche",
};
type GmgnRow = Record<string, unknown> & { address?: string; chain?: string; token_address?: string };
let snapshot: { expires: number; rows: GmgnRow[] } | null = null;
let inflight: Promise<GmgnRow[]> | null = null;
const securityCache = new Map<string, { expires: number; row: GmgnRow }>();

const asNumber = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const asBool = (v: unknown): boolean | null => {
  if (v === true || v === 1 || v === "1" || v === "yes" || v === "true") return true;
  if (v === false || v === 0 || v === "0" || v === "no" || v === "false") return false;
  return null;
};
const ratioPct = (v: unknown) => {
  const n = asNumber(v);
  // GMGN rate fields are fractions in [0, 1]. Treat out-of-range values as unknown.
  return n == null || n < 0 || n > 1 ? null : n * 100;
};
const rowsFrom = (raw: string): GmgnRow[] => {
  const parsed = JSON.parse(raw) as unknown;
  if (Array.isArray(parsed)) return parsed as GmgnRow[];
  if (!parsed || typeof parsed !== "object") return [];
  const root = parsed as Record<string, unknown>;
  const data = root.data && typeof root.data === "object" ? root.data as Record<string, unknown> : root;
  const rank = data.rank ?? data.list ?? data.tokens;
  return Array.isArray(rank) ? rank as GmgnRow[] : [];
};

async function fetchSecurity(chainId: string, address: string): Promise<GmgnRow | null> {
  const chain = CHAINS[chainId];
  if (!chain || !process.env.GMGN_API_KEY) return null;
  const key = chainId + ":" + address.toLowerCase();
  const hit = securityCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.row;
  try {
    const { stdout } = await execFileAsync(process.env.GMGN_CLI_PATH || "gmgn-cli", [
      "token", "security", "--chain", chain, "--address", address, "--raw",
    ], { timeout: 12_000, maxBuffer: 2 * 1024 * 1024, env: { ...process.env, GMGN_API_KEY: process.env.GMGN_API_KEY } });
    const parsed = JSON.parse(String(stdout)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const row = parsed as GmgnRow;
    securityCache.set(key, { expires: Date.now() + 5 * 60_000, row });
    if (securityCache.size > 300) securityCache.delete(securityCache.keys().next().value!);
    return row;
  } catch { return null; }
}

async function fetchTrending(): Promise<GmgnRow[]> {
  if (!process.env.GMGN_API_KEY) return [];
  if (snapshot && snapshot.expires > Date.now()) return snapshot.rows;
  if (inflight) return inflight;
  inflight = (async () => {
    const cli = process.env.GMGN_CLI_PATH || "gmgn-cli";
    const results = await Promise.allSettled(
      Object.values(CHAINS).map(async (chain) => {
        const { stdout } = await execFileAsync(cli, [
          "market", "trending", "--chain", chain, "--interval", "1h",
          "--order-by", "volume", "--limit", "60", "--raw",
        ], {
          timeout: 12_000,
          maxBuffer: 4 * 1024 * 1024,
          env: { ...process.env, GMGN_API_KEY: process.env.GMGN_API_KEY },
        });
        return rowsFrom(String(stdout));
      }),
    );
    const rows = results.flatMap((r) => r.status === "fulfilled" ? r.value : []);
    snapshot = { expires: Date.now() + TTL, rows };
    return rows;
  })().finally(() => { inflight = null; });
  return inflight;
}

/** Read-only GMGN trending feed. Uses GMGN's documented CLI, never its swap commands. */
export async function gmgnTokenRefs(): Promise<{ chainId: string; tokenAddress: string }[]> {
  const rows = await fetchTrending();
  const reverse = Object.fromEntries(Object.entries(CHAINS).map(([dex, gmgn]) => [gmgn, dex]));
  const refs = new Map<string, { chainId: string; tokenAddress: string }>();
  for (const row of rows) {
    const chain = String(row.chain ?? "");
    const chainId = reverse[chain] ?? (chain === "sol" ? "solana" : chain === "eth" ? "ethereum" : chain);
    const tokenAddress = String(row.address ?? row.token_address ?? "");
    if (chainId && tokenAddress) refs.set(`${chainId}:${tokenAddress.toLowerCase()}`, { chainId, tokenAddress });
  }
  return [...refs.values()];
}

export function createGmgnProviders(): {
  matchEngine: MatchEngine | null;
  signals: SignalProvider | null;
} {
  if (!process.env.GMGN_API_KEY) return { matchEngine: null, signals: null };

  const signals: SignalProvider = {
    name: "gmgn",
    async enrich(tokens: Token[]) {
      const rows = await fetchTrending();
      const index = new Map<string, GmgnRow>();
      for (const row of rows) {
        const chain = String(row.chain ?? "");
        const address = String(row.address ?? row.token_address ?? "");
        const chainId = chain === "sol" ? "solana" : chain === "eth" ? "ethereum" : chain;
        if (address && chainId) index.set(`${chainId}:${address.toLowerCase()}`, row);
      }
      return Promise.all(tokens.map(async (token) => {
        const trendingRow = index.get(`${token.chainId}:${token.address.toLowerCase()}`);
        const security = tokens.length === 1 ? await fetchSecurity(token.chainId, token.address) : null;
        const row = { ...(trendingRow ?? {}), ...(security ?? {}) };
        if (!trendingRow && !security) return token;
        const isSolana = token.chainId === "solana";
        const mint = isSolana ? asBool(row.renounced_mint) : null;
        const freeze = isSolana ? asBool(row.renounced_freeze_account) : null;
        const owner = asBool(row.owner_renounced ?? row.is_renounced);
        const honeypot = asBool(row.is_honeypot);
        const wash = asBool(row.is_wash_trading);
        return {
          ...token,
          topHolderPct: ratioPct(row.top_10_holder_rate) ?? token.topHolderPct,
          gmgnRisk: {
            rugRatio: asNumber(row.rug_ratio),
            top10HolderPct: ratioPct(row.top_10_holder_rate),
            insiderPct: ratioPct(row.rat_trader_amount_rate),
            bundlerPct: ratioPct(row.bundler_rate),
            devHoldPct: ratioPct(row.dev_team_hold_rate),
            lockPct: ratioPct(row.lock_percent),
            buyTaxPct: ratioPct(row.buy_tax),
            sellTaxPct: ratioPct(row.sell_tax),
            mintAuthorityActive: mint == null ? null : !mint,
            freezeAuthorityActive: freeze == null ? null : !freeze,
            ownerRenounced: owner,
            honeypot,
            washTrading: wash,
            openSource: asBool(row.open_source ?? row.is_open_source),
            burnStatus: typeof row.burn_status === "string" ? row.burn_status : null,
            creatorStatus: typeof row.creator_token_status === "string" ? row.creator_token_status : null,
            sniperCount: asNumber(row.sniper_count),
            smartMoneyCount: asNumber(row.smart_degen_count),
          },
        };
      }));
    },
  };
  return { matchEngine: null, signals };
}
