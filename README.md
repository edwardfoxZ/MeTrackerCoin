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

## Security limits

Third-party signals are not a full audit. LP locker identity/unlock timestamps, complete proxy upgrade authority, arbitrary dynamic tax/blacklist permissions and wallet clustering are not fully independently verified. Unknown does not mean safe.
