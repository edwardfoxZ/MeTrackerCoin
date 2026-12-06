# MeTrackerCoin

A Next.js 15 memecoin discovery and risk-analysis terminal with a separate **Node.js 20 + TypeScript + Fastify** API in `Server/`. The existing market filters are applied by the standalone API when enabled; Next.js routes keep a local fallback with the same filter rules. Use the standalone service for bounded on-demand cross-provider risk scans.

## Run the frontend

```bash
npm install
npm run dev
```

The frontend runs at http://localhost:3000. Without `BACKEND_URL`, the Next.js API routes use the local DexScreener provider. To use the standalone API, set `BACKEND_URL=http://localhost:4000` and optionally `BACKEND_API_SECRET` in `.env.local`.

## Run the backend

```bash
cd Server
npm install
cp .env.example .env
npm run dev
```

For a production build, run `npm run build` and then `npm start` from `Server/`. The service binds to `0.0.0.0:4000` by default. If `API_SECRET` is enabled, set the same value as `BACKEND_API_SECRET` in the frontend. The browser never receives this secret.

See [Server/README.md](Server/README.md) for API routes, filter query fields, provider coverage, and deployment notes. The selected backend stack is Fastify 5 + TypeScript, schema validation, bounded concurrent provider checks, a short process-local cache, and per-IP rate limiting. Redis is the next step for shared cache/rate-limit state in a multi-instance deployment; the API does not need a database for its current stateless feature set.

## Data and security providers

- DexScreener for discovery, pair and market data.
- GoPlus for EVM token-security signals.
- RugCheck for Solana authority, holder and risk-report signals.
- Optional GMGN CLI integration for extra discovery/security estimates.
- Optional EVM RPC reads for bytecode, EIP-1967 proxy slots and common owner getters.

Provider endpoints can be rate-limited or unavailable. Filter responses report how many candidates had provider data, lacked a response, or were skipped by the configured scan cap. Missing values remain unknown and are not silently treated as safe.

## Token detail view

Click a token to open the workspace: chart on the left, **trader tracker** with PnL in the middle, **dev, top holders and credibility** on the right, an **AI check** banner on top and an **AI agent** chat at the bottom. Market/security token lookups can go through the standalone API; detailed holder, trader and wallet panels continue to use the Next.js API routes.

| Panel | Source | Notes |
|---|---|---|
| Trader tracker | GeckoTerminal pool trades | The last ~300 trades (about 24h at most). PnL is average-cost, realized plus the open position at the latest trade price. Wallets that bought before the window are under-counted. |
| Dev and top holders | RugCheck (Solana), GoPlus (EVM) | Free sources return the top 10-20 holders, so "Show 50" shows as many as exist. Pool/burn/locked accounts are marked and left out of concentration. |
| Wallet routes | Solana RPC | Click a wallet: its last 20 transactions are read for SOL transfers and movements of this token, drawn as a graph. Nodes are tagged dev/holder/trader/pool and are clickable to follow a chain. Solana only. Shows what moved between wallets, not who owns them. |
| Credibility | `src/lib/credibility.ts` | Rule-based 0-100 from liquidity, age, mint/freeze authority, holder concentration, dev holdings, insider wallets and provider risk flags. Checks without data are skipped, and under 50% coverage it shows "Unrated" rather than guessing. |
| AI check and agent | Anthropic API | Optional. Needs `ANTHROPIC_API_KEY` (server-only). The server gathers the data itself and the model is told to use only that. Limited to 12 requests per 10 minutes per IP. |

Extra frontend env vars: `SOLANA_RPC_URL`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`.

Not covered: wallet routes on EVM chains, true "smart money" labels, historical PnL beyond the trade window.

## Security limits

Risk checks cover reported low/unlocked LP, active mint/freeze authorities, honeypot/tax/blacklist/pause signals, adjustable transaction/wallet limits, upgradeable proxies, owner state, top-holder concentration, dev holdings and insider/bundler estimates when providers return those fields. LP locker identity, enforceable unlock dates, arbitrary dynamic tax/blacklist permission paths, every proxy pattern, and wallet ownership/funding clusters are not fully independently verified. A third-party flag or missing field is not a substitute for reading source and verifying state on-chain. Unknown does not mean safe; this is not financial advice or a contract audit.
