import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pairsToTokens } from "../src/lib/dexscreener/normalize";
import type { DexPair, DexTokenRef } from "../src/lib/dexscreener/schema";
import { SEED_KEYS, SEED_TOKENS, tokenKey } from "../src/lib/seeds";
import type { Token } from "../src/lib/types";
import { AsyncTtlCache } from "./cache";

const execFileAsync = promisify(execFile);
const cache = new AsyncTtlCache(600);
const DEX = (process.env.DEXSCREENER_BASE_URL || "https://api.dexscreener.com").replace(/\/$/, "");
const GMGN_CHAINS = (process.env.GMGN_CHAINS || "sol,eth,bsc,base").split(",").map((chain) => chain.trim()).filter(Boolean);
const CHAIN_IDS: Record<string, string> = { sol: "solana", eth: "ethereum", bsc: "bsc", base: "base" };
const MAX_TOKENS_PER_CHAIN = 120;
const BATCH_SIZE = 30;
const REQUEST_CONCURRENCY = 6;

export interface SourceStatus {
  source: string;
  status: "fulfilled" | "rejected" | "not_configured" | "partial";
  error?: string;
}

export interface MarketDiscovery {
  tokens: Token[];
  sourceStatus: SourceStatus[];
  failedSources: SourceStatus[];
  partial: boolean;
  updatedAt: number;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

async function requestJson<T>(url: string, timeoutMs = 9_000): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new Error("Upstream provider did not respond in time.");
  }
  if (!response.ok) throw new Error(`Upstream provider returned HTTP ${response.status}.`);
  try {
    return await response.json() as T;
  } catch {
    throw new Error("Upstream provider returned invalid JSON.");
  }
}

function dex<T>(path: string, ttlMs = 30_000): Promise<T> {
  return cache.get(`dex:${DEX}${path}`, ttlMs, () => requestJson<T>(`${DEX}${path}`));
}

function gmgnRows(raw: unknown): Record<string, unknown>[] {
  const outer = asRecord(raw);
  const root = outer.data && typeof outer.data === "object" ? asRecord(outer.data) : outer;
  return asArray<Record<string, unknown>>(root.rank ?? root.list ?? root.tokens ?? raw);
}

async function runGmgn(args: string[], timeoutMs = 15_000): Promise<unknown> {
  const apiKey = process.env.GMGN_API_KEY;
  if (!apiKey) throw new Error("GMGN_API_KEY is not configured.");
  const executable = process.env.GMGN_CLI_PATH || "gmgn-cli";
  const { stdout } = await execFileAsync(executable, args, {
    timeout: timeoutMs,
    maxBuffer: 5 * 1024 * 1024,
    env: { ...process.env, GMGN_API_KEY: apiKey },
  });
  try {
    return JSON.parse(String(stdout)) as unknown;
  } catch {
    throw new Error("GMGN CLI returned invalid JSON.");
  }
}

async function gmgnTrending(): Promise<{ rows: Record<string, unknown>[]; failures: SourceStatus[] }> {
  if (!process.env.GMGN_API_KEY) return { rows: [], failures: [] };
  return cache.get("gmgn:trending", 45_000, async () => {
    const results = await Promise.allSettled(GMGN_CHAINS.map(async (chain) => gmgnRows(await runGmgn([
      "market", "trending", "--chain", chain, "--interval", "1h", "--order-by", "volume", "--limit", "60", "--raw",
    ]))));
    return {
      rows: results.flatMap((result) => result.status === "fulfilled" ? result.value : []),
      failures: results.flatMap((result, index) => result.status === "rejected" ? [{
        source: `gmgn:${GMGN_CHAINS[index]}`,
        status: "rejected" as const,
        error: errorMessage(result.reason),
      }] : []),
    };
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown upstream error.";
}

async function mapLimit<T, R>(values: T[], concurrency: number, worker: (value: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(values.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(values.length, Math.max(1, concurrency)) }, async () => {
    while (true) {
      const index = next++;
      if (index >= values.length) return;
      results[index] = await worker(values[index]!, index);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function discoverMarket(): Promise<MarketDiscovery> {
  return cache.get("market:discover", Number(process.env.CACHE_TTL_MS || 30_000), async () => {
    const sourceNames = ["dex:top-boosts", "dex:latest-boosts", "dex:latest-profiles", "dex:community-takeovers"];
    const feeds = await Promise.allSettled([
      dex<unknown>("/token-boosts/top/v1", 60_000),
      dex<unknown>("/token-boosts/latest/v1", 60_000),
      dex<unknown>("/token-profiles/latest/v1", 60_000),
      dex<unknown>("/community-takeovers/latest/v1", 60_000),
    ]);
    const sourceStatus: SourceStatus[] = feeds.map((result, index) => ({
      source: sourceNames[index]!,
      status: result.status === "fulfilled" ? "fulfilled" : "rejected",
      ...(result.status === "rejected" ? { error: errorMessage(result.reason) } : {}),
    }));
    const refs: DexTokenRef[] = SEED_TOKENS.map(({ chainId, address }) => ({ chainId, tokenAddress: address }));
    for (const feed of feeds) if (feed.status === "fulfilled") refs.push(...asArray<DexTokenRef>(feed.value));

    if (!process.env.GMGN_API_KEY) {
      sourceStatus.push({ source: "gmgn:trending", status: "not_configured" });
    } else {
      try {
        const gmgn = await gmgnTrending();
        sourceStatus.push({
          source: "gmgn:trending",
          status: gmgn.failures.length ? "partial" : "fulfilled",
          ...(gmgn.failures.length ? { error: `${gmgn.failures.length} chain request(s) failed.` } : {}),
        });
        sourceStatus.push(...gmgn.failures);
        for (const row of gmgn.rows) {
          const rawChain = String(row.chain ?? "");
          const chainId = CHAIN_IDS[rawChain] ?? rawChain;
          const tokenAddress = String(row.address ?? row.token_address ?? "");
          if (chainId && tokenAddress) refs.push({ chainId, tokenAddress });
        }
      } catch (error) {
        sourceStatus.push({ source: "gmgn:trending", status: "rejected", error: errorMessage(error) });
      }
    }

    const byChain = new Map<string, Map<string, string>>();
    for (const ref of refs) {
      const chainId = ref.chainId;
      const address = ref.tokenAddress;
      if (!chainId || !address) continue;
      const set = byChain.get(chainId) ?? new Map<string, string>();
      const tokenId = tokenKey(chainId, address);
      if (set.size < MAX_TOKENS_PER_CHAIN || set.has(tokenId)) set.set(tokenId, address);
      byChain.set(chainId, set);
    }

    const batches: { chainId: string; addresses: string[] }[] = [];
    for (const [chainId, addressMap] of byChain) {
      const addresses = [...addressMap.values()];
      for (let offset = 0; offset < addresses.length; offset += BATCH_SIZE) {
        batches.push({ chainId, addresses: addresses.slice(offset, offset + BATCH_SIZE) });
      }
    }
    const settledBatches = await mapLimit(batches, REQUEST_CONCURRENCY, async (batch) => {
      try {
        const pairs = await requestJson<unknown>(
          `${DEX}/tokens/v1/${encodeURIComponent(batch.chainId)}/${batch.addresses.map(encodeURIComponent).join(",")}`,
          10_000,
        );
        return { status: "fulfilled" as const, pairs: asArray<DexPair>(pairs) };
      } catch (error) {
        return { status: "rejected" as const, pairs: [] as DexPair[], error: errorMessage(error) };
      }
    });

    settledBatches.forEach((result, index) => {
      const batch = batches[index]!;
      sourceStatus.push({
        source: `dex:pairs:${batch.chainId}:${Math.floor(index + 1)}`,
        status: result.status,
        ...(result.status === "rejected" ? { error: result.error } : {}),
      });
    });

    const wanted = new Set([...byChain.values()].flatMap((addresses) => [...addresses.keys()]));
    const pairs = settledBatches.flatMap((result) => result.pairs);
    const tokens = pairsToTokens(pairs, SEED_KEYS)
      .filter((token) => wanted.has(tokenKey(token.chainId, token.address)))
      .sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0));
    const failedSources = sourceStatus.filter((status) => status.status === "rejected" || status.status === "partial");
    return { tokens, sourceStatus, failedSources, partial: failedSources.length > 0, updatedAt: Date.now() };
  });
}

export async function searchMarket(query: string): Promise<Token[]> {
  const data = await dex<{ pairs?: unknown }>(`/latest/dex/search?q=${encodeURIComponent(query)}`, 20_000);
  return pairsToTokens(asArray<DexPair>(data?.pairs), SEED_KEYS)
    .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))
    .slice(0, 40);
}

export async function getMarketToken(chainId: string, address: string): Promise<Token | null> {
  const data = await dex<{ pairs?: unknown }>(`/latest/dex/tokens/${encodeURIComponent(address)}`, 15_000);
  const wanted = tokenKey(chainId, address);
  return pairsToTokens(asArray<DexPair>(data?.pairs), SEED_KEYS)
    .find((token) => tokenKey(token.chainId, token.address) === wanted) ?? null;
}

export function getMarketProviderStatus() {
  let rpcChains: string[] = [];
  try {
    const value = JSON.parse(process.env.EVM_RPC_URLS || "{}") as unknown;
    if (value && typeof value === "object" && !Array.isArray(value)) rpcChains = Object.keys(value);
  } catch {
    // Invalid optional RPC configuration is surfaced as no RPC chains, not a failed health check.
  }
  return {
    dexscreenerConfigured: true,
    gmgnConfigured: Boolean(process.env.GMGN_API_KEY),
    rpcChains,
    cachedEntries: cache.size,
  };
}
