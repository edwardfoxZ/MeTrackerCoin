import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT || 4000),
  HOST = process.env.HOST || "0.0.0.0";
const DEX = (
  process.env.DEXSCREENER_BASE_URL || "https://api.dexscreener.com"
).replace(/\/$/, "");
const GMGN_CHAINS = (process.env.GMGN_CHAINS || "sol,eth,bsc,base")
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean);
const CHAIN_IDS = { sol: "solana", eth: "ethereum", bsc: "bsc", base: "base" };
const EVM_IDS = {
  ethereum: "1",
  bsc: "56",
  base: "8453",
  arbitrum: "42161",
  optimism: "10",
  polygon: "137",
  avalanche: "43114",
};
const RPCS = safeJson(process.env.EVM_RPC_URLS, {});
const cache = new Map();
const seedRefs = [
  {
    chainId: "solana",
    tokenAddress: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  },
  {
    chainId: "solana",
    tokenAddress: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  },
  {
    chainId: "solana",
    tokenAddress: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5",
  },
  {
    chainId: "solana",
    tokenAddress: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
  },
  {
    chainId: "solana",
    tokenAddress: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
  },
  {
    chainId: "ethereum",
    tokenAddress: "0x6982508145454Ce325dDbE47a25d4ec3d2311933",
  },
  {
    chainId: "ethereum",
    tokenAddress: "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE",
  },
  {
    chainId: "ethereum",
    tokenAddress: "0xcf0C122c6b73ff809C693DB761e7BaeBe62b6a2E",
  },
  {
    chainId: "ethereum",
    tokenAddress: "0xE0f63A424a4439cBE457D80E4f4b51aD25b2c56C",
  },
  {
    chainId: "ethereum",
    tokenAddress: "0xaaeE1A9723aaDB7afA2810263653A34bA2C21C7a",
  },
  {
    chainId: "base",
    tokenAddress: "0x532f27101965dd16442E59d40670FaF5eBB142E4",
  },
];
function safeJson(v, f) {
  try {
    return JSON.parse(v);
  } catch {
    return f;
  }
}
function cached(k, ttl, work) {
  const h = cache.get(k);
  if (h && h.until > Date.now()) return h.value;
  const value = Promise.resolve().then(work);
  cache.set(k, { until: Date.now() + ttl, value });
  value.catch(() => cache.delete(k));
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return value;
}
async function jsonFetch(url, timeout = 9000) {
  const r = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
  return r.json();
}
async function dex(path, ttl = 30000) {
  return cached("dex:" + path, ttl, () => jsonFetch(DEX + path));
}
const arr = (v) => (Array.isArray(v) ? v : []);
const key = (c, a) => c + ":" + String(a).toLowerCase();
const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
const pct = (v) => {
  const x = num(v);
  return x !== null && x >= 0 && x <= 1 ? x * 100 : null;
};
function safeUrl(v) {
  try {
    const u = new URL(v);
    return ["http:", "https:"].includes(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
}
function normalizePairs(pairs) {
  const groups = new Map();
  for (const p of pairs) {
    const c = p.chainId,
      a = p.baseToken?.address;
    if (!c || !a || !p.pairAddress) continue;
    const k = key(c, a);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  return [...groups.values()].map((pools) => {
    const active = pools.filter((p) => (p.volume?.h24 || 0) >= 1000),
      p = [...(active.length ? active : pools)].sort(
        (a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0),
      )[0],
      info = pools.find((x) => x.info?.imageUrl)?.info || p.info || {},
      created = pools
        .map((x) => num(x.pairCreatedAt))
        .filter((x) => x !== null && x > 0);
    return {
      id: key(p.chainId, p.baseToken.address),
      chainId: p.chainId,
      address: p.baseToken.address,
      pairAddress: p.pairAddress,
      dexId: p.dexId || "unknown",
      name: p.baseToken.name || "Unknown token",
      symbol: p.baseToken.symbol || "???",
      logoUrl: safeUrl(info.imageUrl),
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
      url:
        safeUrl(p.url) ||
        `https://dexscreener.com/${encodeURIComponent(p.chainId)}/${encodeURIComponent(p.pairAddress)}`,
      websites: arr(info.websites)
        .map((x) => safeUrl(x.url))
        .filter(Boolean),
      socials: arr(info.socials)
        .map((s) => ({
          platform: String(s.platform || s.type || "link").toLowerCase(),
          url: safeUrl(s.url),
        }))
        .filter((s) => s.url),
      boosts: Math.max(0, ...pools.map((x) => x.boosts?.active || 0)),
      curated: false,
    };
  });
}
async function gmgnCli(args, timeout = 15000) {
  if (!process.env.GMGN_API_KEY)
    throw new Error("GMGN_API_KEY is not configured");
  const { stdout } = await execFileAsync(
    process.env.GMGN_CLI_PATH || "gmgn-cli",
    args,
    {
      timeout,
      maxBuffer: 5 * 1024 * 1024,
      env: { ...process.env, GMGN_API_KEY: process.env.GMGN_API_KEY },
    },
  );
  return safeJson(String(stdout), null);
}
function gmgnRows(raw) {
  const root = raw?.data && typeof raw.data === "object" ? raw.data : raw;
  return arr(root?.rank || root?.list || root?.tokens || raw);
}
async function gmgnTrending() {
  if (!process.env.GMGN_API_KEY)
    return { rows: [], failures: [], disabled: true };
  return cached("gmgn:trending", 45000, async () => {
    const results = await Promise.allSettled(
      GMGN_CHAINS.map(async (c) =>
        gmgnRows(
          await gmgnCli([
            "market",
            "trending",
            "--chain",
            c,
            "--interval",
            "1h",
            "--order-by",
            "volume",
            "--limit",
            "60",
            "--raw",
          ]),
        ),
      ),
    );
    return {
      rows: results.flatMap((x) => (x.status === "fulfilled" ? x.value : [])),
      failures: results
        .map((x, i) =>
          x.status === "rejected"
            ? {
                source: "gmgn:" + GMGN_CHAINS[i],
                error: String(x.reason?.message || x.reason),
              }
            : null,
        )
        .filter(Boolean),
    };
  });
}
const bool = (v) =>
  v === true || v === 1 || v === "1" || v === "true" || v === "yes";
function boolOrNull(v) {
  if ([true, 1, "1", "true", "yes"].includes(v)) return true;
  if ([false, 0, "0", "false", "no"].includes(v)) return false;
  return null;
}
function mapGmgn(r) {
  return {
    rugRatio: num(r.rug_ratio),
    top10HolderPct: pct(r.top_10_holder_rate),
    insiderPct: pct(r.rat_trader_amount_rate),
    bundlerPct: pct(r.bundler_rate),
    devHoldPct: pct(r.dev_team_hold_rate),
    lockPct: pct(r.lock_percent),
    buyTaxPct: pct(r.buy_tax),
    sellTaxPct: pct(r.sell_tax),
    mintAuthorityActive:
      r.renounced_mint == null ? null : !bool(r.renounced_mint),
    freezeAuthorityActive:
      r.renounced_freeze_account == null
        ? null
        : !bool(r.renounced_freeze_account),
    ownerRenounced: boolOrNull(r.owner_renounced ?? r.is_renounced),
    honeypot: boolOrNull(r.is_honeypot),
    washTrading: boolOrNull(r.is_wash_trading),
    openSource: boolOrNull(r.open_source ?? r.is_open_source),
    burnStatus: typeof r.burn_status === "string" ? r.burn_status : null,
    creatorStatus:
      typeof r.creator_token_status === "string"
        ? r.creator_token_status
        : null,
    sniperCount: num(r.sniper_count),
    smartMoneyCount: num(r.smart_degen_count),
  };
}
function riskFlags(g = {}) {
  const f = [],
    add = (id, severity, label, evidence) =>
      f.push({ id, severity, label, evidence });
  if (g.honeypot === true)
    add(
      "honeypot",
      "critical",
      "GMGN honeypot signal",
      "GMGN reports selling may be blocked.",
    );
  if (g.mintAuthorityActive === true)
    add(
      "mint-authority",
      "high",
      "Mint authority active",
      "GMGN reports mint authority remains active.",
    );
  if (g.freezeAuthorityActive === true)
    add(
      "freeze-authority",
      "high",
      "Freeze authority active",
      "GMGN reports freeze authority remains active.",
    );
  if (g.ownerRenounced === false)
    add(
      "owner-control",
      "medium",
      "Owner not renounced",
      "GMGN reports ownership remains active; exact permissions are not enumerated.",
    );
  if (g.washTrading === true)
    add(
      "wash-trading",
      "high",
      "Wash trading signal",
      "GMGN flags potentially artificial trading.",
    );
  if (g.rugRatio != null && g.rugRatio >= 0.3)
    add("rug-score", "high", "Elevated GMGN rug score", String(g.rugRatio));
  if (g.sellTaxPct != null && g.sellTaxPct >= 10)
    add("sell-tax", "high", "High sell tax", String(g.sellTaxPct) + "%");
  if (g.lockPct != null && g.lockPct < 50)
    add(
      "lp-lock",
      "medium",
      "Low reported LP lock",
      String(g.lockPct) + "%; locker and unlock not verified.",
    );
  return f;
}
async function evmProbe(chain, address) {
  const rpc = RPCS[chain];
  if (!rpc || !EVM_IDS[chain])
    return {
      status: "not_configured",
      chainRpc: false,
      contractCode: "unknown",
      proxy: { implementation: "unknown", admin: "unknown", beacon: "unknown" },
      owner: "unknown",
    };
  let id = 0;
  const rpcCall = async (method, params) => {
    const r = await fetch(rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) throw new Error("RPC HTTP " + r.status);
    const b = await r.json();
    if (b.error) throw new Error(b.error.message || "RPC error");
    return b.result;
  };
  const slot = (hex) => rpcCall("eth_getStorageAt", [address, hex, "latest"]),
    slots = {
      implementation:
        "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",
      admin:
        "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103",
      beacon:
        "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50",
    };
  try {
    const [code, impl, admin, beacon, ownerResult, getOwnerResult] =
      await Promise.all([
        rpcCall("eth_getCode", [address, "latest"]),
        slot(slots.implementation),
        slot(slots.admin),
        slot(slots.beacon),
        rpcCall("eth_call", [
          { to: address, data: "0x8da5cb5b" },
          "latest",
        ]).catch(() => null),
        rpcCall("eth_call", [
          { to: address, data: "0x893d20e8" },
          "latest",
        ]).catch(() => null),
      ]);
    const addr = (v) =>
        v && /^0x0{24}[0-9a-fA-F]{40}$/.test(v) && !/^0x0+$/.test(v)
          ? "0x" + v.slice(-40)
          : null,
      implementation = addr(impl),
      adminAddress = addr(admin),
      beaconAddress = addr(beacon),
      word = ownerResult || getOwnerResult,
      owner =
        word && /^0x0{24}[0-9a-fA-F]{40}$/.test(word) && !/^0x0+$/.test(word)
          ? "0x" + word.slice(-40)
          : word === "0x" + "0".repeat(64)
            ? "renounced"
            : "unknown";
    return {
      status: "ok",
      chainRpc: true,
      contractCode: code && code !== "0x" ? "present" : "empty",
      proxy: {
        implementation: implementation || "not_detected",
        admin: adminAddress || "not_detected",
        beacon: beaconAddress || "not_detected",
      },
      owner,
      ownerReadMethod: ownerResult
        ? "owner()"
        : getOwnerResult
          ? "getOwner()"
          : "unavailable",
      note: "EIP-1967 slots and common owner getters only; not a full proxy or privilege audit.",
    };
  } catch (e) {
    return {
      status: "error",
      chainRpc: true,
      error: String(e.message || e),
      contractCode: "unknown",
      proxy: { implementation: "unknown", admin: "unknown", beacon: "unknown" },
      owner: "unknown",
    };
  }
}
async function securityReport(chain, address) {
  const [g, e] = await Promise.allSettled([
      gmgnSecurity(chain, address),
      evmProbe(chain, address),
    ]),
    gmgn = g.status === "fulfilled" && g.value ? mapGmgn(g.value) : null,
    evm =
      e.status === "fulfilled"
        ? e.value
        : { status: "error", error: String(e.reason?.message || e.reason) };
  return {
    chain,
    address,
    checkedAt: new Date().toISOString(),
    providerSignals: {
      gmgn: gmgn
        ? { status: "reported", data: gmgn, rawSource: "GMGN" }
        : {
            status: process.env.GMGN_API_KEY ? "unavailable" : "not_configured",
          },
    },
    onChain: evm,
    independentChecks: {
      lpLocker: {
        status: "unknown",
        reason:
          "No chain-specific locker registry/event decoder configured. GMGN lock percentage is not proof of locker identity or unlock time.",
      },
      proxyAdmin: {
        status:
          evm.proxy?.admin && evm.proxy.admin !== "not_detected"
            ? "observed"
            : "unknown",
        value: evm.proxy?.admin ?? "unknown",
        reason:
          "EIP-1967 admin slot only; custom proxy patterns may not be detected.",
      },
      dynamicTaxAndBlacklist: {
        status: "unknown",
        reason:
          "Requires verified source/ABI and reachable permission-path analysis; ownership alone is insufficient.",
      },
      walletClustering: {
        status: "unknown",
        reason:
          "No address-level holder/funding graph provider configured. Aggregate holder percentages are insufficient.",
      },
    },
    riskFlags: riskFlags(gmgn || {}),
    disclaimer:
      "Third-party metrics and limited read-only RPC probes are indicators, not an audit. Unknown does not mean safe.",
  };
}
async function gmgnSecurity(chain, address) {
  const m = { solana: "sol", ethereum: "eth", bsc: "bsc", base: "base" },
    c = m[chain];
  if (!c || !process.env.GMGN_API_KEY) return null;
  return cached(
    "gmgn:security:" + chain + ":" + address.toLowerCase(),
    300000,
    async () => {
      const raw = await gmgnCli([
        "token",
        "security",
        "--chain",
        c,
        "--address",
        address,
        "--raw",
      ]);
      return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
    },
  );
}
function rankMatches(tokens) {
  return tokens
    .map((token) => {
      const v = Math.log10(Math.max(1, token.volume24h || 0)) / 9,
        l = Math.log10(Math.max(1, token.liquidityUsd || 0)) / 8,
        m = Math.max(-1, Math.min(1, (token.priceChange?.h24 || 0) / 100)),
        score = Math.round(
          Math.max(
            0,
            Math.min(100, (v * 0.4 + l * 0.35 + (m + 1) * 0.125) * 100),
          ),
        );
      return {
        token,
        score,
        reasons: ["24h volume", "pool liquidity", "24h momentum"],
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);
}
async function discovery() {
  return cached(
    "discover",
    Number(process.env.CACHE_TTL_MS || 30000),
    async () => {
      const names = [
          "dex:top-boosts",
          "dex:latest-boosts",
          "dex:latest-profiles",
          "dex:community-takeovers",
          "gmgn:trending",
        ],
        jobs = [
          dex("/token-boosts/top/v1", 60000),
          dex("/token-boosts/latest/v1", 60000),
          dex("/token-profiles/latest/v1", 60000),
          dex("/community-takeovers/latest/v1", 60000),
          gmgnTrending(),
        ],
        settled = await Promise.allSettled(jobs),
        sourceStatus = settled.map((r, i) => ({
          source: names[i],
          status: r.status,
          ...(r.status === "rejected"
            ? { error: String(r.reason?.message || r.reason) }
            : {}),
        })),
        refs = [...seedRefs];
      for (let i = 0; i < 4; i++)
        if (settled[i].status === "fulfilled")
          refs.push(...arr(settled[i].value));
      let gmgnFailures = [];
      if (settled[4].status === "fulfilled") {
        gmgnFailures = settled[4].value.failures;
        for (const row of settled[4].value.rows) {
          const c = String(row.chain || ""),
            chainId = CHAIN_IDS[c] || c,
            address = String(row.address || row.token_address || "");
          if (chainId && address) refs.push({ chainId, tokenAddress: address });
        }
      }
      const byChain = new Map();
      for (const r of refs) {
        if (!r.chainId || !r.tokenAddress) continue;
        const set = byChain.get(r.chainId) || new Map();
        if (set.size < 120)
          set.set(String(r.tokenAddress).toLowerCase(), r.tokenAddress);
        byChain.set(r.chainId, set);
      }
      const batchesToRun = [];
      for (const [chain, addresses] of byChain) {
        const list = [...addresses.values()];
        for (let i = 0; i < list.length; i += 30)
          batchesToRun.push({
            source: "dex:pairs:" + chain,
            run: () =>
              jsonFetch(
                DEX +
                  "/tokens/v1/" +
                  encodeURIComponent(chain) +
                  "/" +
                  list
                    .slice(i, i + 30)
                    .map(encodeURIComponent)
                    .join(","),
                10000,
              ),
          });
      }
      const batches = await Promise.allSettled(
        batchesToRun.map((x) => x.run()),
      );
      for (let i = 0; i < batches.length; i++)
        sourceStatus.push({
          source: batchesToRun[i].source,
          status: batches[i].status,
          ...(batches[i].status === "rejected"
            ? { error: String(batches[i].reason?.message || batches[i].reason) }
            : {}),
        });
      for (const f of gmgnFailures)
        sourceStatus.push({
          source: f.source,
          status: "rejected",
          error: f.error,
        });
      const pairs = batches.flatMap((x) =>
          x.status === "fulfilled" ? arr(x.value) : [],
        ),
        wanted = new Set(
          [...byChain.entries()].flatMap(([c, m]) =>
            [...m.keys()].map((a) => key(c, a)),
          ),
        ),
        tokens = normalizePairs(pairs)
          .filter((t) => wanted.has(key(t.chainId, t.address)))
          .sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0)),
        failedSources = sourceStatus.filter((x) => x.status === "rejected");
      return {
        tokens,
        matches: rankMatches(tokens),
        matchEngine: "server-heuristic",
        source: "dexscreener",
        sourceStatus,
        failedSources,
        partial: failedSources.length > 0,
        updatedAt: Date.now(),
      };
    },
  );
}
const validChain = (v) => /^[a-z0-9-]{2,30}$/.test(v),
  validAddress = (v) => /^[a-zA-Z0-9:_.-]{3,120}$/.test(v) && !v.includes("..");
function send(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(raw),
  });
  res.end(raw);
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost"),
    allowed = (process.env.CORS_ORIGINS || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    origin = req.headers.origin;
  if (origin && allowed.includes(origin)) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "Origin");
    res.setHeader("access-control-allow-headers", "authorization,content-type");
    res.setHeader("access-control-allow-methods", "GET,OPTIONS");
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  if (req.method !== "GET")
    return send(res, 405, { error: "Method not allowed" });
  if (url.pathname === "/health")
    return send(res, 200, {
      ok: true,
      service: "MeTrackerCoin Server",
      gmgnConfigured: Boolean(process.env.GMGN_API_KEY),
      rpcChains: Object.keys(RPCS),
      time: new Date().toISOString(),
    });
  if (
    process.env.API_SECRET &&
    req.headers.authorization !== "Bearer " + process.env.API_SECRET
  )
    return send(res, 401, { error: "Unauthorized" });
  try {
    if (url.pathname === "/v1/discover")
      return send(res, 200, await discovery());
    if (url.pathname === "/v1/search") {
      const q = (url.searchParams.get("q") || "").trim();
      if (!q || q.length > 100)
        return send(res, 400, { error: "Query must be 1-100 characters." });
      const data = await dex(
        "/latest/dex/search?q=" + encodeURIComponent(q),
        20000,
      );
      return send(res, 200, {
        tokens: normalizePairs(arr(data?.pairs))
          .sort((a, b) => (b.liquidityUsd || 0) - (a.liquidityUsd || 0))
          .slice(0, 40),
        source: "dexscreener",
        partial: false,
        sourceStatus: [{ source: "dex:search", status: "fulfilled" }],
      });
    }
    const m = url.pathname.match(/^\/v1\/(token|security)\/([^/]+)\/([^/]+)$/);
    if (m) {
      const [, kind, chain, address] = m;
      if (!validChain(chain) || !validAddress(address))
        return send(res, 400, { error: "Invalid chain or address." });
      if (kind === "security")
        return send(res, 200, await securityReport(chain, address));
      const data = await dex(
          "/latest/dex/tokens/" + encodeURIComponent(address),
          15000,
        ),
        token = normalizePairs(arr(data?.pairs)).find(
          (t) =>
            t.chainId === chain &&
            t.address.toLowerCase() === address.toLowerCase(),
        );
      if (!token)
        return send(res, 404, {
          error: "No DexScreener pools found for this token.",
        });
      const report = await securityReport(chain, address);
      if (report.providerSignals.gmgn.status === "reported")
        token.gmgnRisk = report.providerSignals.gmgn.data;
      token.securityReport = report;
      return send(res, 200, {
        token,
        source: "dexscreener",
        partial: report.providerSignals.gmgn.status !== "reported",
        sourceStatus: [
          { source: "dex:token", status: "fulfilled" },
          {
            source: "gmgn:security",
            status: report.providerSignals.gmgn.status,
          },
        ],
      });
    }
    return send(res, 404, { error: "Not found" });
  } catch (e) {
    return send(res, 502, { error: String(e?.message || e), partial: true });
  }
});
server.listen(PORT, HOST, () =>
  process.stdout.write(
    `MeTrackerCoin Server listening on http://${HOST}:${PORT}\n`,
  ),
);
