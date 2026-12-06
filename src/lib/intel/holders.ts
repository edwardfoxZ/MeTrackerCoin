import "server-only";
import { cachedJson, IntelError, SOLANA_ADDRESS } from "./http";
import type { Holder, ProviderRisk, TokenIntel } from "./types";

const GOPLUS_CHAIN: Record<string, string> = { ethereum: "1", bsc: "56", base: "8453", arbitrum: "42161", polygon: "137", avalanche: "43114" };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number.parseFloat(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const flag = (v: unknown): boolean | null => (v === "1" || v === 1 || v === true ? true : v === "0" || v === 0 || v === false ? false : null);

const empty = (chainId: string, address: string, reason: string): TokenIntel => ({
  chainId, address, provider: null, available: false, reason, holders: [], totalHolders: null, dev: null,
  mintAuthorityActive: null, freezeAuthorityActive: null, ownerRenounced: null, honeypot: null, rugged: null,
  insiderWallets: null, buyTaxPct: null, sellTaxPct: null, risks: [], fetchedAt: Date.now(),
});

/** RugCheck report -> TokenIntel. Every field is optional upstream. */
export function parseRugcheck(raw: unknown, chainId: string, address: string): TokenIntel {
  const r = obj(raw);
  const pools = new Set<string>();
  for (const m of arr(r.markets)) {
    const market = obj(m);
    for (const k of ["pubkey", "mintLP", "liquidityA", "liquidityB"]) {
      const v = str(market[k]);
      if (v) pools.add(v);
    }
  }

  const holders: Holder[] = arr(r.topHolders).map((h): Holder | null => {
    const row = obj(h);
    const wallet = str(row.owner) ?? str(row.address);
    const pct = num(row.pct);
    if (!wallet || pct == null) return null;
    const isPool = pools.has(wallet) || pools.has(str(row.address) ?? "");
    return { address: wallet, pct, isPool, insider: row.insider === true, tag: isPool ? "Pool" : null };
  }).filter((h): h is Holder => !!h);

  const creator = str(r.creator);
  const devHolder = creator ? holders.find((h) => h.address === creator) : undefined;
  const authority = (v: unknown) => (v == null ? false : true); // null means revoked in RugCheck reports
  const risks: ProviderRisk[] = arr(r.risks).map((x): ProviderRisk | null => {
    const risk = obj(x);
    const name = str(risk.name);
    if (!name) return null;
    const level = str(risk.level);
    return { name, level: level === "danger" ? "danger" : level === "warn" ? "warn" : "info", description: str(risk.description) ?? "" };
  }).filter((x): x is ProviderRisk => !!x);

  const fee = obj(r.transferFee);
  return {
    chainId, address, provider: "rugcheck", available: true, holders,
    totalHolders: num(r.totalHolders),
    dev: creator ? { address: creator, holdPct: devHolder?.pct ?? null } : null,
    mintAuthorityActive: "mintAuthority" in r ? authority(r.mintAuthority) : null,
    freezeAuthorityActive: "freezeAuthority" in r ? authority(r.freezeAuthority) : null,
    ownerRenounced: null,
    honeypot: null,
    rugged: typeof r.rugged === "boolean" ? r.rugged : null,
    insiderWallets: num(r.graphInsidersDetected) ?? (holders.length ? holders.filter((h) => h.insider).length : null),
    buyTaxPct: null,
    sellTaxPct: num(fee.pct),
    risks,
    fetchedAt: Date.now(),
  };
}

const ZERO_ADDRESSES = /^0x0{39}[0-9a-f]$|^0x000000000000000000000000000000000000dead$/i;

/** GoPlus token_security result -> TokenIntel. GoPlus reports shares as fractions (0.05 = 5%). */
export function parseGoplus(raw: unknown, chainId: string, address: string): TokenIntel {
  const result = obj(obj(raw).result);
  const r = obj(result[address.toLowerCase()] ?? Object.values(result)[0]);
  if (!Object.keys(r).length) return empty(chainId, address, "GoPlus has no record for this token.");

  const holders: Holder[] = arr(r.holders).map((h): Holder | null => {
    const row = obj(h);
    const wallet = str(row.address);
    const pct = num(row.percent);
    if (!wallet || pct == null) return null;
    const burn = ZERO_ADDRESSES.test(wallet);
    const tag = burn ? "Burn" : str(row.tag) ?? (row.is_locked === 1 || row.is_locked === "1" ? "Locked" : null);
    return { address: wallet, pct: pct * 100, isPool: burn || row.is_locked === 1 || row.is_locked === "1" || row.is_contract === 1 && !!tag, insider: false, tag };
  }).filter((h): h is Holder => !!h);

  const creator = str(r.creator_address);
  const creatorPct = num(r.creator_percent);
  const owner = str(r.owner_address);
  const risks: ProviderRisk[] = [];
  const add = (cond: boolean, name: string, level: ProviderRisk["level"], description: string) => cond && risks.push({ name, level, description });
  add(flag(r.is_honeypot) === true, "Honeypot", "danger", "GoPlus reports this token cannot be sold.");
  add(flag(r.is_open_source) === false, "Closed source", "warn", "The contract source is not verified.");
  add(flag(r.is_mintable) === true, "Mintable", "warn", "The owner can create more tokens.");
  add(flag(r.can_take_back_ownership) === true, "Ownership can be reclaimed", "warn", "Renouncing ownership may not be permanent.");
  add(flag(r.hidden_owner) === true, "Hidden owner", "warn", "A hidden owner can control the contract.");
  add(flag(r.is_proxy) === true, "Upgradeable proxy", "warn", "The contract logic can be changed.");
  add(flag(r.transfer_pausable) === true, "Transfers can be paused", "warn", "The owner can pause transfers.");
  add(flag(r.is_blacklisted) === true, "Blacklist function", "warn", "The owner can block wallets from trading.");

  return {
    chainId, address, provider: "goplus", available: true, holders,
    totalHolders: num(r.holder_count),
    dev: creator ? { address: creator, holdPct: creatorPct != null ? creatorPct * 100 : null } : null,
    mintAuthorityActive: flag(r.is_mintable),
    freezeAuthorityActive: null,
    ownerRenounced: owner == null ? null : ZERO_ADDRESSES.test(owner) || owner === "",
    honeypot: flag(r.is_honeypot),
    rugged: null,
    insiderWallets: null,
    buyTaxPct: num(r.buy_tax) != null ? num(r.buy_tax)! * 100 : null,
    sellTaxPct: num(r.sell_tax) != null ? num(r.sell_tax)! * 100 : null,
    risks,
    fetchedAt: Date.now(),
  };
}

export async function fetchIntel(chainId: string, address: string): Promise<TokenIntel> {
  try {
    if (chainId === "solana") {
      if (!SOLANA_ADDRESS.test(address)) return empty(chainId, address, "Not a valid Solana address.");
      const raw = await cachedJson<unknown>(`rc:${address}`, `https://api.rugcheck.xyz/v1/tokens/${address}/report`, { ttl: 120_000, timeout: 12_000 });
      return parseRugcheck(raw, chainId, address);
    }
    const id = GOPLUS_CHAIN[chainId];
    if (!id) return empty(chainId, address, `Holder and security data is not available for ${chainId}.`);
    const raw = await cachedJson<unknown>(`gp:${chainId}:${address.toLowerCase()}`, `https://api.gopluslabs.io/api/v1/token_security/${id}?contract_addresses=${encodeURIComponent(address)}`, { ttl: 120_000 });
    return parseGoplus(raw, chainId, address);
  } catch (error) {
    if (error instanceof IntelError) return empty(chainId, address, error.message);
    throw error;
  }
}
