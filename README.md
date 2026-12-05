# MemeTracker

A dark, neon-pink memecoin discovery terminal: Next.js 15 (App Router), TypeScript, Tailwind CSS, shadcn-style components on Radix, Framer Motion and Lucide.

## Run it

Requires Node.js 20.19+ (22.12+ to run the tests).

```bash
npm install
npm run dev        # http://localhost:3000
```

No API keys or `.env` file are needed. Other commands: `npm run build && npm start`, `npm run typecheck`, `npm test`.

To work offline with invented demo data:

```bash
cp .env.example .env.local   # then set DATA_MODE=mock
```

## Features

- Search by symbol, name or address (press `/` to focus)
- "Top matches by AI" carousel and discovery grid, refreshed every 10s
- Filters (market cap, liquidity, age, chain, 24h volume, 24h change, hide high-risk) and sorting; a drawer below 1024px
- Detail view with a DexScreener chart embed and stats, linkable via `?token=chain:address`
- Risk badges, loading, empty and error states

## What the numbers mean

- **"AI" matches are not AI yet.** `src/lib/ranking.ts` scores volume (40), liquidity (30), 24h momentum (20) and buy share (10). High-risk tokens are excluded. Paid boosts are ignored.
- **"Trending" is assembled here.** The app combines pinned established memes (`src/lib/seeds.ts`), recently profiled tokens, community takeovers, boosted tokens and optional GMGN trending feeds (paid boosts are labelled on cards). It is not DexScreener's website trending list. "Popularity" sorting is 24h volume in discovery and liquidity in search.
- **Blue checkmark** = on the pinned list. It is not an audit or endorsement.
- **Card sparklines** are approximations joined from the 5m/1h/6h/24h changes, not price history.
- Price, liquidity and volume are for one **main pool** (deepest among pools with at least $1K daily volume). Age is the oldest pool seen.
- **Dogecoin** trades on its own chain, so DexScreener does not list the native coin. A "DOGE" search returns other tokens using that ticker.

## Risk heuristics (`src/lib/risk.ts`)

| Badge | Rule |
|---|---|
| Very low liq / Low liq | under $10K / under $50K |
| < 24h old / New | oldest pool under 1 day / 7 days |
| Thin vs mcap | liquidity under $1M and under 2% of market cap |
| Sell pressure | 100+ transactions and sells over 2x buys |
| Crashing / Parabolic | 24h change at or below -50% / at or above +200% |
| Concentrated | top holders 30%+ (**only if a provider supplies it; DexScreener does not**) |

DexScreener alone does not expose contract privileges, honeypots or LP-lock verification. Optional GMGN signals add reported mint/freeze, ownership, honeypot, wash-trading, insider/bundler, dev-hold, tax and LP-lock metrics. These are third-party signals, not independent audits; locker legitimacy, unlock dates, proxy admin permissions and wallet relationships still require deeper chain-specific verification. Missing data is not a clean result.

## Structure

```
src/
  app/                  page, layout, API routes (/api/discover, /api/search, /api/token/[chain]/[address])
  components/           UI; components/ui holds the shadcn-style primitives
  hooks/                data fetching and debounce
  lib/
    dexscreener/        HTTP client (timeout, short cache), raw types, normalizer
    providers/          provider interfaces + dexscreener, mock, gmgn
    types.ts            the app's own Token model
    risk.ts ranking.ts filters.ts format.ts seeds.ts
tests/                  unit tests for the pure logic
```

The browser only calls this app's API routes. The one exception is the chart iframe and token logos.

## Environment variables

| Name | Purpose |
|---|---|
| `DATA_MODE` | `live` (default) or `mock` |
| `DEXSCREENER_BASE_URL` | override the API host (testing or a proxy) |
| `GMGN_API_KEY` | reserved; unused today |

## GMGN.ai integration

The optional read-only GMGN feed uses the documented `gmgn-cli market trending` and `gmgn-cli token security` commands.

1. Install the CLI on the Node.js host: `npm install -g gmgn-cli`.
2. Apply for an API key at <https://gmgn.ai/ai>.
3. Set `GMGN_API_KEY` in the server environment. Optionally set `GMGN_CLI_PATH` if the executable is not on `PATH`.

The adapter requests 1h trending on Solana, Ethereum, BSC, Base, Arbitrum and Avalanche, caches trending results for 45 seconds, and uses token addresses to expand DexScreener pool discovery. The token detail endpoint performs a token-specific GMGN security lookup and caches it for five minutes.

GMGN findings include top-10 holder concentration, rug-risk estimate, honeypot and wash-trading flags, insider/bundler activity, developer holdings, mint/freeze authority (Solana), owner status, source verification, taxes and reported LP lock percentage. Missing values remain unknown. The detailed security query is unfiltered; the trending feed may apply GMGN's chain-specific default safety filters, so it is not a complete list of risky tokens.

This integration requires a persistent Node.js runtime with child-process support and a working `gmgn-cli` executable. It is disabled when `GMGN_API_KEY` is unset. Only read-only commands are invoked; no swap, wallet, or trading private key is used. GMGN metrics are third-party signals, not independent audits. The app does not yet verify locker legitimacy, unlock dates, proxy admin permissions, or linked-wallet relationships.


## Before deploying publicly

- Read the [DEX Screener API terms](https://docs.dexscreener.com/api/api-terms-and-conditions). They restrict making the API available to third parties and building products that compete directly with DEX Screener.
- Profile and boost endpoints are rate limited (about 60 requests/minute). The cache is in memory, per server instance; use a shared cache if you scale out.
- The API routes have no authentication or per-user rate limit. Add one.

## Not included

Wallet connection (button is a disabled placeholder), notifications, watchlists, trading.
