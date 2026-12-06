# MeTrackerCoin API

Standalone TypeScript API for the MeTrackerCoin Next.js app. It runs on **Node.js 20.19+**, uses **Fastify 5**, and keeps upstream I/O asynchronous. The dashboard's existing filters are applied here before tokens are returned. A small in-memory TTL/LRU cache de-duplicates concurrent provider requests; risk scans use a bounded concurrency and candidate cap.

## Run locally

```bash
cd Server
npm install
cp .env.example .env
npm run dev
```

Production build and run:

```bash
cd Server
npm install
npm run build
npm start
```

The API listens on `0.0.0.0:4000` by default. From the frontend, set `BACKEND_URL=http://localhost:4000` and (if enabled) the matching `BACKEND_API_SECRET` in the root `.env.local`. Set the same `API_SECRET` in `Server/.env`. The secret stays server-side and is not sent to browser code.

## Endpoints

- `GET /health` — unauthenticated liveness and provider configuration summary.
- `GET /v1/discover` — cached market discovery, filters and heuristic matches.
- `GET /v1/search?q=...` — token search with the same filters.
- `GET /v1/token/:chain/:address` — normalized market data and available security signals.
- `GET /v1/security/:chain/:address` — normalized risk signals, provider status and limited EVM probes.

All `/v1/*` routes require `Authorization: Bearer <API_SECRET>` when `API_SECRET` is configured. The API rate-limits by client IP. CORS is deny-by-default for browser origins; set `CORS_ORIGINS` to a comma-separated allowlist only if browsers must call this service directly. The recommended frontend path is the same-origin Next.js API proxy.

## Filter query contract

The filter UI continues to use its existing ranges, chain, age, change and **Hide known high-risk** controls. The frontend serializes those to USD-valued API query fields:

- `minMarketCapUsd`, `maxMarketCapUsd`
- `minLiquidityUsd`, `maxLiquidityUsd`
- `minVolume24hUsd`, `maxVolume24hUsd`
- `chain` (`all` or a chain id)
- `age` (`any`, `1d`, `7d`, `30d`, `180d`, `older`)
- `change` (`any`, `gainers`, `losers`, `movers`)
- `hideHighRisk` (`true` or `false`)

Example:

```text
GET /v1/discover?chain=solana&minLiquidityUsd=10000&age=7d&hideHighRisk=true
```

Market constraints run before the security scan. When `hideHighRisk=true`, the backend checks at most `RISK_SCAN_LIMIT` eligible tokens concurrently (`RISK_SCAN_CONCURRENCY`). Per-token provider responses are cached. Responses include `filtering.totalBefore`, `filtering.totalAfter` and `filtering.riskScan` counts (`candidates`, `scanned` provider lookups, `withProviderData`, `withoutProviderData`, `notScanned`, `limit`). A failed or missing provider result is **unknown, not safe**; unknown candidates remain visible and are disclosed in the response/UI.

## Providers and risk coverage

- **DexScreener** — normalized pool, price, liquidity, volume and discovery feeds.
- **GoPlus** — EVM security and holder metadata where a token record is available.
- **RugCheck** — Solana authority, holder, insider and risk-report metadata.
- **GMGN (optional)** — requires an installed `gmgn-cli` and `GMGN_API_KEY`; used for extra discovery and risk estimates.
- **EVM RPC (optional)** — bytecode, EIP-1967 slots and common `owner()`/`getOwner()` reads for configured chains.

Provider signals are best-effort and may be delayed, rate-limited, incomplete or contradictory. The service deliberately preserves `null` for fields a provider did not report. LP lock percentages or holder addresses are **not** proof of a recognized locker, LP ownership, a current lock, or an enforceable unlock time. Custom proxies and arbitrary tax/blacklist permission paths are not fully audited. Top-holder and insider estimates do not prove wallet ownership or funding links. The service is a screening aid, not a contract audit or trading recommendation.

## Operations and scaling

The current cache and API rate limiter are process-local. For a multi-instance deployment, move cache/single-flight state and rate-limit counters to Redis, terminate TLS at a trusted reverse proxy, configure `TRUST_PROXY=true` only behind that proxy, and use provider-specific RPC/API keys with monitoring. Persisting token snapshots or user filter presets would be a separate PostgreSQL feature; the current API is stateless and does not need a database.
