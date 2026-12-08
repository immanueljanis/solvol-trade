## Why

On Solana, a trader can bet on the direction of SOL, but not on how much SOL moves. No Solana product lets a user go long or short on SOL volatility itself. LPs and option sellers lose money when SOL moves a lot, and they have no direct hedge for it. Toly's percolator-lean v2 engine went live on 2026-12-07 with permissionless markets and an operator oracle. Thus we can ship a volatility perp now without a new on-chain program.

## What Changes

- Add the SOL-VOL index: the annualized realized volatility of SOL, in vol points, from public Pyth SOL/USD prices. Anyone can compute it again from Pyth hourly closes.
- Add an oracle keeper. It pushes the live index to our market on percolator-lean v2 (devnet) and passes funding with each price update.
- Add the SOL-VOL perp market on devnet: our own Dex, a test USDC mint (6 decimals), low leverage (about 2.8x).
- Add a maker desk. It is the counterparty for each user trade. It co-signs a bilateral trade at the mark and keeps its net exposure inside a limit.
- Add a web app: connect Phantom or Solflare on devnet, get test USDC, open and close long or short VOL, see the index, the position, the PnL and the funding. It includes an LP hedge calculator.
- Add a replay mode. It feeds a past stress window into a second demo market at high speed, so a user can see a volatility spike in minutes.

Out of scope:

- Mainnet, real USDC and real funds.
- A new on-chain program, or changes to percolator-lean.
- An AMM, a matcher program or an order book. The maker desk is the only liquidity.
- Permissionless LPs and the insurance module.
- A mobile app.

## Capabilities

### New Capabilities

- `vol-index`: the SOL-VOL index math, its data sources and the bootstrap from history.
- `oracle-keeper`: the process that pushes the index and the funding to the market.
- `solvol-market`: the devnet deployment (Dex, mint, market parameters, maker portfolio) and its manifest.
- `maker-desk`: the counterparty service that builds, checks and co-signs trades.
- `trading-app`: the web app for traders and LPs.
- `replay-demo`: the replay of a past volatility window on a demo market.

### Modified Capabilities

None. This is the first change.

## Impact

- New code: `vendor/percolator/` (a pinned copy of seven client files from `aeyakovenko/percolator-cli`, Apache-2.0), `src/` (index math, Pyth sources, keeper, maker desk, HTTP server), `scripts/` (devnet setup), `web/` (Vite and React app).
- New dependencies, each checked before install: `@solana/web3.js` (pinned, not 1.95.6 or 1.95.7), `@solana/spl-token`, `tsx`, `typescript`, `vite`, `react`, `react-dom`, the Solana wallet adapter packages.
- External reads: the Pyth SOL/USD account on Solana mainnet (live price, read only) and Binance public hourly candles (history). Neither needs a key.
- Devnet only. The keeper and the maker desk hold devnet keys in `keys/`, which git ignores.
- Hosting for the keeper and the server is an open decision. It can have a recurring cost.
