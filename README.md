# MeTrackerCoin

Next.js 15 frontend for a memecoin discovery and risk-analysis terminal. The standalone Node.js backend lives in `Server/`.

## Frontend

```bash
npm install
npm run dev
```

Requires Node.js 20.19+. The frontend runs at http://localhost:3000. Without `BACKEND_URL`, it uses its existing local API providers. To use the separate backend, set `BACKEND_URL=http://localhost:4000` and optionally `BACKEND_API_SECRET` in `.env.local`.

## Backend

See [Server/README.md](Server/README.md). Start it in another terminal:

```bash
cd Server
cp .env.example .env
npm start
```

Set the same `API_SECRET` in the backend and `BACKEND_API_SECRET` in the frontend if you enable backend authentication.

## Data and security providers

- DexScreener + GeckoTerminal for market discovery and pair data.
- GoPlus for EVM token-security signals.
- RugCheck for Solana token-risk and authority signals.
- Optional EVM RPC reads for bytecode, EIP-1967 proxy slots and common owner getters.

The backend uses public/free provider access and does not require GMGN credentials. Public endpoints have rate limits and can be unavailable. Provider status is exposed in discovery responses.

## Token detail view

Click any token to open the workspace: chart on the left, **trader tracker** with PnL in the middle, **dev, top holders and credibility** on the right, an **AI check** banner on top and an **AI agent** chat at the bottom. These panels call the Next.js API routes directly (they do not go through `Server/`).

| Panel | Source | Notes |
|---|---|---|
| Trader tracker | GeckoTerminal pool trades | The last ~300 trades (about 24h at most). PnL is average-cost, realized plus the open position at the latest trade price. Wallets that bought before the window are under-counted. |
| Dev and top holders | RugCheck (Solana), GoPlus (EVM) | Free sources return the top 10-20 holders, so "Show 50" shows as many as exist. Pool/burn/locked accounts are marked and left out of concentration. |
| Wallet routes | Solana RPC | Click a wallet: its last 20 transactions are read for SOL transfers and movements of this token, drawn as a graph. Nodes are tagged dev/holder/trader/pool and are clickable to follow a chain. Solana only. Shows what moved between wallets, not who owns them. |
| Credibility | `src/lib/credibility.ts` | Rule-based 0-100 from liquidity, age, mint/freeze authority, holder concentration, dev holdings, insider wallets and provider risk flags. Edit `WEIGHTS` to change it. Checks without data are skipped, and under 50% coverage it shows "Unrated" rather than guessing. |
| AI check and agent | Anthropic API | Optional. Needs `ANTHROPIC_API_KEY` (server-only). The server gathers the data itself and the model is told to use only that. Limited to 12 requests per 10 minutes per IP. |

Extra env vars: `SOLANA_RPC_URL` (the public endpoint is rate limited; use a provider URL for real use), `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`.

Not covered: wallet routes on EVM chains, true "smart money" labels, historical PnL beyond the trade window.

## Security limits

Third-party signals are not a full audit. LP locker identity/unlock timestamps, complete proxy upgrade authority, arbitrary dynamic tax/blacklist permissions and wallet clustering are not fully independently verified. Unknown does not mean safe.
