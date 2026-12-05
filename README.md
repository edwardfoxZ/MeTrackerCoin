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

Set the same `API_SECRET` in the backend and `BACKEND_API_SECRET` in the frontend if you enable backend authentication. The Next.js API routes proxy requests to the server; the secret is not sent to browser code.

## Backend responsibilities

- DexScreener discovery/search and GMGN read-only trending/security lookups.
- Provider timeouts, caching, source health, and explicit partial-result reporting.
- Normalized token data and heuristic ranking.
- Evidence-based security reports, including EVM bytecode, EIP-1967 proxy slots and common owner getter probes when an RPC URL is configured.

## Security limits

The server explicitly reports these as unknown until the required chain-specific adapters are configured:
- LP locker contract identity and actual unlock timestamps.
- Full proxy upgrade authority and non-EIP-1967 proxy patterns.
- Whether arbitrary contract code can dynamically change taxes, blacklist wallets, pause trading, or otherwise restrict transfers.
- Wallet clustering and common funding relationships.

GMGN metrics are third-party signals. EVM RPC probes are limited read-only observations, not a full audit. Unknown does not mean safe. The first backend version does not claim to independently verify LP locks, dynamic tax/blacklist powers, or wallet relationships.

## UI

The frontend design and filters are unchanged. Existing API routes keep their contracts; backend responses add provider health and security-report metadata.
