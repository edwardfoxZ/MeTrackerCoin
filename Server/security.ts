import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { assessSecuritySignals } from "../src/lib/risk";
import type { TokenSecuritySignals } from "../src/lib/types";
import { AsyncTtlCache } from "./cache";

const execFileAsync = promisify(execFile);

const cache = new AsyncTtlCache(1_000);
const EVM_CHAIN_IDS: Record<string, string> = {
  ethereum: "1", bsc: "56", base: "8453", arbitrum: "42161", optimism: "10", polygon: "137", avalanche: "43114",
};
const ZERO_OR_BURN = /^0x0{40}$|^0x000000000000000000000000000000000000dead$/i;

export type ProviderState = "reported" | "no_record" | "not_configured" | "unavailable";
export interface ProviderStatus {
  status: ProviderState;
  error?: string;
}
export interface SecurityBundle {
  signals: TokenSecuritySignals | null;
  providers: {
    goplus: ProviderStatus;
    rugcheck: ProviderStatus;
    gmgn: ProviderStatus;
  };
}

interface ProviderResult {
  status: ProviderState;
  signals: TokenSecuritySignals | null;
  error?: string;
}

type Row = Record<string, unknown>;
const asRecord = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const asArray = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const stringValue = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;

function numericValue(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(number) ? number : null;
}

function boolValue(value: unknown): boolean | null {
  if (value === true || value === 1 || value === "1" || value === "true" || value === "yes") return true;
  if (value === false || value === 0 || value === "0" || value === "false" || value === "no") return false;
  return null;
}

function anyTrue(...values: unknown[]): boolean | null {
  const parsed = values.map(boolValue).filter((value): value is boolean => value != null);
  if (parsed.includes(true)) return true;
  return parsed.length ? false : null;
}

/** GoPlus expresses holder/tax shares as fractions in its token-security response. */
function percentValue(value: unknown): number | null {
  const number = numericValue(value);
  if (number == null || number < 0) return null;
  return number <= 1 ? number * 100 : number;
}

function emptySignals(source: TokenSecuritySignals["sources"][number]): TokenSecuritySignals {
  return {
    sources: [source], checkedAt: Date.now(),
    honeypot: null, mintAuthorityActive: null, freezeAuthorityActive: null, ownerRenounced: null,
    blacklistFunction: null, transferPausable: null, proxy: null, verifiedSource: null, taxModifiable: null, limitsModifiable: null,
    buyTaxPct: null, sellTaxPct: null, top10HolderPct: null, devHoldPct: null, insiderPct: null, bundlerPct: null,
    lpLockedPct: null, lpUnlocked: null, lpBurned: null, lpLockerAddress: null, lpUnlockAt: null, rugged: null,
  };
}

function hasUsableSignal(signals: TokenSecuritySignals): boolean {
  return Object.entries(signals).some(([key, value]) => key !== "sources" && key !== "checkedAt" && value != null);
}

function timestampMs(value: unknown): number | null {
  const number = numericValue(value);
  if (number != null) return number < 1e12 ? number * 1_000 : number;
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function lpHolderSignals(rows: unknown[]): Pick<TokenSecuritySignals, "lpLockedPct" | "lpUnlocked" | "lpBurned" | "lpLockerAddress" | "lpUnlockAt"> {
  const known = rows.map(asRecord).map((row) => ({
    row,
    address: stringValue(row.address),
    share: percentValue(row.percent),
    locked: boolValue(row.is_locked),
  })).filter((item) => item.share != null && item.share > 0);
  const statusRows = known.filter((item) => item.locked != null);
  const totalReportedShare = known.reduce((sum, item) => sum + (item.share ?? 0), 0);
  const lockedShare = known.reduce((sum, item) => sum + (item.locked === true ? item.share ?? 0 : 0), 0);
  const lockedPct = totalReportedShare > 0 ? Math.min(100, Math.max(0, lockedShare / totalReportedShare * 100)) : null;
  // Do not call a partial top-holder list fully locked/unlocked unless it represents almost all reported LP supply.
  const coverageIsBroad = totalReportedShare >= 90;
  const lpUnlocked = coverageIsBroad && statusRows.length > 0 && lockedPct != null && lockedPct <= 1 ? true : null;
  const burnShare = known.reduce((sum, item) => sum + (item.address && ZERO_OR_BURN.test(item.address) ? item.share ?? 0 : 0), 0);
  const lpBurned = coverageIsBroad && burnShare / totalReportedShare >= 0.99 ? true : null;
  let unlockAt: number | null = null;
  let lockerAddress: string | null = null;
  for (const item of known) {
    for (const detail of asArray(item.row.locked_detail)) {
      const row = asRecord(detail);
      unlockAt = timestampMs(row.end_time ?? row.unlock_time ?? row.unlockAt ?? row.release_time);
      lockerAddress ??= stringValue(row.locker_address ?? row.lock_contract ?? row.contract_address ?? row.locker);
      if (unlockAt != null && lockerAddress != null) break;
    }
    if (unlockAt != null && lockerAddress != null) break;
  }
  return {
    lpLockedPct: statusRows.length ? lockedPct : null,
    lpUnlocked,
    lpBurned,
    // Only retain an address explicitly labelled as a lock contract by GoPlus.
    lpLockerAddress: lockerAddress,
    lpUnlockAt: unlockAt,
  };
}

/** Pure parser, exported so provider edge cases can be tested without network access. */
export function parseGoPlusSignals(raw: unknown, chainId: string, address: string): TokenSecuritySignals | null {
  const root = asRecord(raw);
  const results = asRecord(root.result);
  const record = asRecord(results[address.toLowerCase()] ?? Object.values(results)[0]);
  if (!Object.keys(record).length) return null;
  const signals = emptySignals("goplus");
  const holders = asArray(record.holders).map(asRecord);
  const humanHolders = holders.filter((holder) => {
    const holderAddress = stringValue(holder.address);
    const tag = String(holder.tag ?? "").toLowerCase();
    return !(holderAddress && ZERO_OR_BURN.test(holderAddress)) && boolValue(holder.is_locked) !== true && !/(?:pool|locker|burn)/.test(tag);
  });
  const topHolderShares = humanHolders.slice(0, 10).map((holder) => percentValue(holder.percent)).filter((value): value is number => value != null);
  const top10 = topHolderShares.length ? topHolderShares.reduce((sum, value) => sum + value, 0) : null;
  const creatorPct = percentValue(record.creator_percent);
  const ownerAddress = stringValue(record.owner_address);
  const lp = lpHolderSignals(asArray(record.lp_holders));
  Object.assign(signals, {
    honeypot: boolValue(record.is_honeypot),
    mintAuthorityActive: boolValue(record.is_mintable),
    ownerRenounced: ownerAddress == null ? null : ownerAddress === "" || ZERO_OR_BURN.test(ownerAddress),
    blacklistFunction: boolValue(record.is_blacklisted ?? record.is_blacklist),
    transferPausable: boolValue(record.transfer_pausable),
    proxy: boolValue(record.is_proxy),
    verifiedSource: boolValue(record.is_open_source),
    taxModifiable: anyTrue(record.slippage_modifiable, record.personal_slippage_modifiable),
    limitsModifiable: boolValue(record.anti_whale_modifiable),
    buyTaxPct: percentValue(record.buy_tax),
    sellTaxPct: percentValue(record.sell_tax),
    top10HolderPct: top10,
    devHoldPct: creatorPct,
    ...lp,
  });
  // The holder field is not an ownership graph; no insider/bundler estimate is inferred here.
  return hasUsableSignal(signals) ? signals : null;
}

/** Pure parser for documented RugCheck authority, holder, insider and risk fields. */
export function parseRugCheckSignals(raw: unknown): TokenSecuritySignals | null {
  const record = asRecord(raw);
  if (!Object.keys(record).length) return null;
  const signals = emptySignals("rugcheck");
  const pools = new Set<string>();
  for (const item of asArray(record.markets)) {
    const market = asRecord(item);
    for (const key of ["pubkey", "mintLP", "liquidityA", "liquidityB"]) {
      const value = stringValue(market[key]);
      if (value) pools.add(value);
    }
  }
  const holders = asArray(record.topHolders).map(asRecord).filter((holder) => {
    const owner = stringValue(holder.owner) ?? stringValue(holder.address);
    return !!owner && !pools.has(owner) && !pools.has(stringValue(holder.address) ?? "");
  });
  const top10Shares = holders.slice(0, 10).map((holder) => numericValue(holder.pct)).filter((value): value is number => value != null && value >= 0);
  const creator = stringValue(record.creator);
  const creatorHolder = creator ? holders.find((holder) => (stringValue(holder.owner) ?? stringValue(holder.address)) === creator) : undefined;
  const insiderRows = holders.filter((holder) => holder.insider === true);
  const hasInsiderLabels = holders.some((holder) => Object.hasOwn(holder, "insider"));
  const risks = asArray(record.risks).map(asRecord);
  const lpUnlockedRisk = risks.some((risk) => /(?:lp|liquidity).*(?:unlocked|not\s+locked|no\s+lock)|(?:unlocked|not\s+locked).*(?:lp|liquidity)/i.test(`${String(risk.name ?? "")} ${String(risk.description ?? "")}`));
  const lpBurnedRisk = risks.some((risk) => /lp.*burn|burn.*lp/i.test(`${String(risk.name ?? "")} ${String(risk.description ?? "")}`));
  const lpBurned = boolValue(record.lpBurned ?? record.lp_burned) ?? (lpBurnedRisk ? true : null);
  Object.assign(signals, {
    mintAuthorityActive: Object.hasOwn(record, "mintAuthority") ? record.mintAuthority != null : null,
    freezeAuthorityActive: Object.hasOwn(record, "freezeAuthority") ? record.freezeAuthority != null : null,
    rugged: boolValue(record.rugged),
    top10HolderPct: top10Shares.length ? top10Shares.reduce((sum, value) => sum + value, 0) : null,
    devHoldPct: creatorHolder ? numericValue(creatorHolder.pct) : null,
    insiderPct: hasInsiderLabels ? insiderRows.reduce((sum, holder) => sum + (numericValue(holder.pct) ?? 0), 0) : null,
    lpUnlocked: lpUnlockedRisk ? true : boolValue(record.lpUnlocked ?? record.lp_unlocked),
    lpBurned,
  });
  return hasUsableSignal(signals) ? signals : null;
}

function parseGmgnSignals(raw: unknown): TokenSecuritySignals | null {
  const outer = asRecord(raw);
  const root = outer.data && typeof outer.data === "object" ? asRecord(outer.data) : outer;
  const nested = root.security && typeof root.security === "object" ? asRecord(root.security) : root;
  const signals = emptySignals("gmgn");
  const number = (value: unknown) => {
    const result = numericValue(value);
    return result != null && result >= 0 && result <= 1 ? result * 100 : result;
  };
  const renouncedMint = boolValue(nested.renounced_mint);
  const renouncedFreeze = boolValue(nested.renounced_freeze_account);
  const burnStatus = String(nested.burn_status ?? "").toLowerCase();
  Object.assign(signals, {
    honeypot: boolValue(nested.is_honeypot),
    mintAuthorityActive: renouncedMint == null ? null : !renouncedMint,
    freezeAuthorityActive: renouncedFreeze == null ? null : !renouncedFreeze,
    ownerRenounced: boolValue(nested.owner_renounced ?? nested.is_renounced),
    blacklistFunction: boolValue(nested.is_blacklisted),
    transferPausable: boolValue(nested.transfer_pausable),
    proxy: boolValue(nested.is_proxy),
    verifiedSource: boolValue(nested.open_source ?? nested.is_open_source),
    taxModifiable: anyTrue(nested.tax_modifiable, nested.can_change_tax, nested.slippage_modifiable),
    limitsModifiable: anyTrue(nested.anti_whale_modifiable, nested.max_tx_modifiable, nested.max_wallet_modifiable),
    buyTaxPct: number(nested.buy_tax),
    sellTaxPct: number(nested.sell_tax),
    top10HolderPct: number(nested.top_10_holder_rate),
    devHoldPct: number(nested.dev_team_hold_rate),
    insiderPct: number(nested.rat_trader_amount_rate),
    bundlerPct: number(nested.bundler_rate),
    lpLockedPct: number(nested.lock_percent),
    lpUnlocked: numericValue(nested.lock_percent) === 0 ? true : null,
    lpBurned: burnStatus.includes("burn") ? true : null,
    rugged: boolValue(nested.is_rugged ?? nested.rugged),
  });
  return hasUsableSignal(signals) ? signals : null;
}

function mergeSignals(signals: (TokenSecuritySignals | null)[]): TokenSecuritySignals | null {
  const available = signals.filter((signal): signal is TokenSecuritySignals => signal != null);
  if (!available.length) return null;
  const merged = emptySignals(available[0]!.sources[0]!);
  const fields: (keyof Omit<TokenSecuritySignals, "sources" | "checkedAt">)[] = [
    "honeypot", "mintAuthorityActive", "freezeAuthorityActive", "ownerRenounced", "blacklistFunction", "transferPausable",
    "proxy", "verifiedSource", "taxModifiable", "limitsModifiable", "buyTaxPct", "sellTaxPct", "top10HolderPct", "devHoldPct", "insiderPct", "bundlerPct",
    "lpLockedPct", "lpUnlocked", "lpBurned", "lpLockerAddress", "lpUnlockAt", "rugged",
  ];
  for (const field of fields) {
    const value = available.map((signal) => signal[field]).find((candidate) => candidate != null);
    if (value !== undefined) (merged[field] as unknown) = value;
  }
  merged.sources = [...new Set(available.flatMap((signal) => signal.sources))];
  merged.checkedAt = Math.max(...available.map((signal) => signal.checkedAt));
  return merged;
}

async function requestJson<T>(url: string, timeoutMs = 8_000): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new Error("Provider request timed out or could not connect.");
  }
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}.`);
  try {
    return await response.json() as T;
  } catch {
    throw new Error("Provider returned invalid JSON.");
  }
}

async function providerCall(source: "goplus" | "rugcheck" | "gmgn", work: () => Promise<TokenSecuritySignals | null>): Promise<ProviderResult> {
  try {
    const signals = await work();
    return signals ? { status: "reported", signals } : { status: "no_record", signals: null };
  } catch (error) {
    return { status: "unavailable", signals: null, error: error instanceof Error ? error.message : `${source} request failed.` };
  }
}

async function getGoPlus(chainId: string, address: string): Promise<ProviderResult> {
  const chain = EVM_CHAIN_IDS[chainId];
  if (!chain) return { status: "not_configured", signals: null };
  return providerCall("goplus", () => cache.get(`goplus:${chainId}:${address.toLowerCase()}`, 120_000, async () => {
    const raw = await requestJson<unknown>(`https://api.gopluslabs.io/api/v1/token_security/${chain}?contract_addresses=${encodeURIComponent(address)}`);
    return parseGoPlusSignals(raw, chainId, address);
  }));
}

async function getRugCheck(chainId: string, address: string): Promise<ProviderResult> {
  if (chainId !== "solana") return { status: "not_configured", signals: null };
  return providerCall("rugcheck", () => cache.get(`rugcheck:${address}`, 120_000, async () => {
    const raw = await requestJson<unknown>(`https://api.rugcheck.xyz/v1/tokens/${encodeURIComponent(address)}/report`, 10_000);
    return parseRugCheckSignals(raw);
  }));
}

async function getGmgn(chainId: string, address: string): Promise<ProviderResult> {
  const chain = ({ solana: "sol", ethereum: "eth", bsc: "bsc", base: "base" } as Record<string, string>)[chainId];
  if (!process.env.GMGN_API_KEY || !chain) return { status: "not_configured", signals: null };
  const addressKey = chainId === "solana" ? address : address.toLowerCase();
  return providerCall("gmgn", () => cache.get(`gmgn:security:${chainId}:${addressKey}`, 300_000, async () => {
    const executable = process.env.GMGN_CLI_PATH || "gmgn-cli";
    const { stdout } = await execFileAsync(executable, ["token", "security", "--chain", chain, "--address", address, "--raw"], {
      timeout: 15_000,
      maxBuffer: 5 * 1024 * 1024,
      env: { ...process.env, GMGN_API_KEY: process.env.GMGN_API_KEY },
    });
    let raw: unknown;
    try { raw = JSON.parse(String(stdout)) as unknown; }
    catch { throw new Error("GMGN CLI returned invalid JSON."); }
    return parseGmgnSignals(raw);
  }));
}

export async function getSecurityBundle(chainId: string, address: string): Promise<SecurityBundle> {
  const addressKey = chainId === "solana" ? address : address.toLowerCase();
  return cache.get(`security-bundle:${chainId}:${addressKey}`, 120_000, async () => {
    const [goplus, rugcheck, gmgn] = await Promise.all([
      getGoPlus(chainId, address),
      getRugCheck(chainId, address),
      getGmgn(chainId, address),
    ]);
    // Prefer the chain-specific primary source; GMGN fills fields the primary source omits.
    const ordered = chainId === "solana" ? [rugcheck, gmgn, goplus] : [goplus, gmgn, rugcheck];
    return {
      signals: mergeSignals(ordered.map((result) => result.signals)),
      providers: {
        goplus: { status: goplus.status, ...(goplus.error ? { error: goplus.error } : {}) },
        rugcheck: { status: rugcheck.status, ...(rugcheck.error ? { error: rugcheck.error } : {}) },
        gmgn: { status: gmgn.status, ...(gmgn.error ? { error: gmgn.error } : {}) },
      },
    };
  });
}

interface EvmProbe {
  status: "ok" | "not_configured" | "error";
  chainRpc: boolean;
  contractCode: "present" | "empty" | "unknown";
  proxy: { implementation: string; admin: string; beacon: string };
  owner: string;
  ownerReadMethod?: string;
  error?: string;
  note?: string;
}

function safeJson<T>(value: string | undefined, fallback: T): T {
  try { return value ? JSON.parse(value) as T : fallback; }
  catch { return fallback; }
}

export async function probeEvm(chainId: string, address: string): Promise<EvmProbe> {
  const rpcs = safeJson<Record<string, string>>(process.env.EVM_RPC_URLS, {});
  const rpc = rpcs[chainId];
  const unknown = { status: "not_configured" as const, chainRpc: false, contractCode: "unknown" as const, proxy: { implementation: "unknown", admin: "unknown", beacon: "unknown" }, owner: "unknown" };
  if (!rpc || !EVM_CHAIN_IDS[chainId]) return unknown;
  let id = 0;
  const rpcCall = async (method: string, params: unknown[]) => {
    const response = await fetch(rpc, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }), signal: AbortSignal.timeout(9_000),
    });
    if (!response.ok) throw new Error(`RPC returned HTTP ${response.status}.`);
    const body = await response.json() as { result?: string; error?: { message?: string } };
    if (body.error) throw new Error(body.error.message || "RPC request failed.");
    return body.result ?? null;
  };
  const slots = {
    implementation: "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",
    admin: "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103",
    beacon: "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50",
  };
  try {
    const [code, implementationSlot, adminSlot, beaconSlot, ownerResult, getOwnerResult] = await Promise.all([
      rpcCall("eth_getCode", [address, "latest"]),
      rpcCall("eth_getStorageAt", [address, slots.implementation, "latest"]),
      rpcCall("eth_getStorageAt", [address, slots.admin, "latest"]),
      rpcCall("eth_getStorageAt", [address, slots.beacon, "latest"]),
      rpcCall("eth_call", [{ to: address, data: "0x8da5cb5b" }, "latest"]).catch(() => null),
      rpcCall("eth_call", [{ to: address, data: "0x893d20e8" }, "latest"]).catch(() => null),
    ]);
    const getAddress = (word: string | null) => word && /^0x0{24}[0-9a-f]{40}$/i.test(word) && !/^0x0+$/.test(word) ? `0x${word.slice(-40)}` : null;
    const implementation = getAddress(implementationSlot);
    const admin = getAddress(adminSlot);
    const beacon = getAddress(beaconSlot);
    const ownerWord = ownerResult ?? getOwnerResult;
    const ownerAddress = getAddress(ownerWord);
    const owner = ownerAddress ?? (ownerWord === `0x${"0".repeat(64)}` ? "renounced" : "unknown");
    return {
      status: "ok", chainRpc: true, contractCode: code && code !== "0x" ? "present" : "empty",
      proxy: { implementation: implementation ?? "not_detected", admin: admin ?? "not_detected", beacon: beacon ?? "not_detected" },
      owner, ownerReadMethod: ownerResult ? "owner()" : getOwnerResult ? "getOwner()" : "unavailable",
      note: "EIP-1967 slots and common owner getters only. Custom proxies and full privilege paths may not be detected.",
    };
  } catch (error) {
    return {
      status: "error", chainRpc: true, contractCode: "unknown",
      proxy: { implementation: "unknown", admin: "unknown", beacon: "unknown" }, owner: "unknown",
      error: error instanceof Error ? error.message : "RPC request failed.",
    };
  }
}

export async function securityReport(chainId: string, address: string) {
  const [bundle, onChain] = await Promise.all([getSecurityBundle(chainId, address), probeEvm(chainId, address)]);
  const signals = bundle.signals ? { ...bundle.signals } : null;
  if (signals && onChain.status === "ok") {
    if (onChain.owner === "renounced") signals.ownerRenounced = true;
    else if (/^0x[0-9a-f]{40}$/i.test(onChain.owner)) signals.ownerRenounced = false;
    if ([onChain.proxy.implementation, onChain.proxy.admin, onChain.proxy.beacon].some((value) => value !== "not_detected" && value !== "unknown")) signals.proxy = true;
  }
  const lpReported = !!signals && (signals.lpLockedPct != null || signals.lpUnlocked != null || signals.lpBurned != null || signals.lpUnlockAt != null || signals.lpLockerAddress != null);
  const controlsReported = !!signals && (signals.blacklistFunction != null || signals.transferPausable != null || signals.taxModifiable != null || signals.limitsModifiable != null || signals.sellTaxPct != null);
  return {
    chain: chainId,
    address,
    checkedAt: new Date().toISOString(),
    providerSignals: bundle.providers,
    securitySignals: signals,
    onChain,
    independentChecks: {
      lpLocker: {
        status: lpReported ? "reported" : "unknown",
        value: signals ? { lockedPct: signals.lpLockedPct, burned: signals.lpBurned, lockerAddress: signals.lpLockerAddress, unlockAt: signals.lpUnlockAt } : null,
        reason: "Provider lock percentages and addresses are not proof of a recognized locker, LP ownership, or enforceable unlock. Verify the pool position and lock transaction on-chain.",
      },
      proxyAdmin: {
        status: onChain.status === "ok" && onChain.proxy.admin !== "not_detected" ? "observed" : "unknown",
        value: onChain.proxy.admin,
        reason: "Only the EIP-1967 admin slot is checked. Custom proxy patterns and upgrade permissions may be missed.",
      },
      dynamicTaxAndBlacklist: {
        status: controlsReported ? "reported" : "unknown",
        value: signals ? { blacklistFunction: signals.blacklistFunction, transferPausable: signals.transferPausable, taxModifiable: signals.taxModifiable, limitsModifiable: signals.limitsModifiable, buyTaxPct: signals.buyTaxPct, sellTaxPct: signals.sellTaxPct } : null,
        reason: "Third-party capability flags are not a verified-source permission-path analysis; adjustable taxes can be missed.",
      },
      walletClustering: {
        status: signals?.insiderPct != null || signals?.bundlerPct != null ? "reported" : "unknown",
        value: signals ? { insiderPct: signals.insiderPct, bundlerPct: signals.bundlerPct, devHoldPct: signals.devHoldPct } : null,
        reason: "Aggregate estimates are not proof of common ownership or funding. A complete wallet graph is not configured.",
      },
    },
    riskFlags: signals ? assessSecuritySignals(signals) : [],
    disclaimer: "Provider data and limited read-only RPC probes are indicators, not an audit. A missing field is unknown, not safe.",
  };
}
