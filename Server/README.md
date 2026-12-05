# MeTrackerCoin Server

Standalone Node.js backend for the MeTrackerCoin frontend. Node.js 20.19+; Node built-ins only.

## Run

```bash
cd Server
cp .env.example .env
npm start
```

Default port: 4000.

## API

- `GET /health`
- `GET /v1/discover`
- `GET /v1/search?q=...`
- `GET /v1/token/:chain/:address`
- `GET /v1/security/:chain/:address`

If `API_SECRET` is set, all routes except `/health` require `Authorization: Bearer <API_SECRET>`.

## Providers

- **DexScreener:** pair data, boosts, profiles, community takeovers, search and token details.
- **GeckoTerminal:** trending and new pools across Solana, Ethereum, BNB Chain and Base. Pool token addresses are resolved through DexScreener before appearing as normalized market records.
- **GoPlus:** EVM token-security signals (honeypot, ownership/permission flags, tax indicators and related metadata).
- **RugCheck:** Solana token risk report and authority/risk metadata.
- **EVM RPC (optional):** bytecode, EIP-1967 implementation/admin/beacon slots and common owner()/getOwner() getters when an RPC URL is configured.

No GMGN account, API key, or paid subscription is required by this backend. Public provider endpoints have rate limits and can change or become unavailable. Results are cached and each discovery source is isolated; responses include `sourceStatus`, `failedSources` and `partial`.

## Connect the frontend

Set `BACKEND_URL=http://localhost:4000` and optionally `BACKEND_API_SECRET` in the frontend `.env.local`. Set the matching `API_SECRET` in this service. The secret is not sent to browser code. Use HTTPS and infrastructure-level rate limiting for public deployment.

## Security limits

GoPlus and RugCheck are third-party signals, not independent audits. LP locker identity and unlock timestamps are not independently verified. EIP-1967 probes do not detect every proxy pattern or prove the complete upgrade authority. Dynamic tax/blacklist permissions require verified-source and permission-path analysis. Wallet clustering requires a holder/funding graph provider. Solana authority fields are reported from RugCheck, not independently verified by an RPC adapter.

A provider's missing or failed result is `unknown`, not safe. Limited RPC reads and third-party risk scores are not a full audit.
