# MeTrackerCoin Server

Standalone Node.js backend for the MeTrackerCoin frontend. It owns upstream API calls, caching, partial-source reporting, GMGN enrichment, and security analysis. Node.js 20.19+; Node built-ins only.

## Run
```bash
cd Server
cp .env.example .env
npm start
```
The process reads environment variables from its environment; load .env with your process manager or hosting platform. Default port: 4000.

## API
- GET /health
- GET /v1/discover
- GET /v1/search?q=...
- GET /v1/token/:chain/:address
- GET /v1/security/:chain/:address

If API_SECRET is set, all routes except /health require Authorization: Bearer <API_SECRET>.

## Data sources and partial responses
DexScreener discovery combines latest profiles, boosts, community takeovers and pinned seed addresses. Optional GMGN trending uses the documented read-only gmgn-cli market trending command; token security uses gmgn-cli token security. Install gmgn-cli on the persistent Node host and set GMGN_API_KEY. Each upstream request is isolated; the discovery response includes sourceStatus, failedSources and partial instead of silently treating failures as an empty market.

GMGN trending addresses are resolved through DexScreener for pool and market data. A GMGN token with no DexScreener pool is not yet displayed as a complete market token. GMGN may apply default filters to trending results.

## Security analysis and limits
- GMGN metrics are third-party reported signals, not independent verification.
- With an EVM_RPC_URLS entry, the server reads bytecode, EIP-1967 implementation/admin/beacon slots and common owner()/getOwner() getters.
- LP locker identity and unlock timestamps remain unknown until a chain-specific locker registry and event decoder are configured.
- Dynamic tax/blacklist permissions remain unknown until verified source/ABI and reachable permission-path analysis are implemented.
- Wallet clustering/funding relationships remain unknown until an address-level holder and transaction-graph provider is connected.
- Solana authority analysis is not independently probed in this first backend version.

Unknown does not mean safe. Limited RPC reads are not a full audit.

## Connect the frontend
Set BACKEND_URL=http://localhost:4000 and optionally BACKEND_API_SECRET in the frontend .env.local. Set the matching API_SECRET in this service. The Next.js API routes proxy requests server-to-server; the secret is not sent to browser code. Use HTTPS and infrastructure-level rate limiting for public deployment.
