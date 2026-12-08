# Design

## Context

See proposal.md for the motivation. The facts below shape the approach.

- percolator-lean v2 runs on devnet at commit 08abab6, the same code as mainnet round 5 (live since 2026-12-07). Program `DHzXoAtjPckyz8t5HvdkESdPerGR7TUPeD1MHCKnj2Cw`. Source: `lean-devnet/08abab6/manifest-v2-devnet-r5.json` in `aeyakovenko/percolator-cli`.
- CreateMarket is permissionless and reads no signer. A market has one oracle authority. It can never change.
- `UpdateOracle` takes a price and an optional funding amount. The program refuses an update when |new price - mark| + funding > mark × maxMoveBps. It accepts one update per slot.
- A market that an oracle adapter feeds never gets funding. A market with an operator oracle and a funding cap (`fundingCfg`) does.
- Toly's devnet smoke script (`scripts/_lean-v2-smoke-devnet.ts`) already proves three things we need: operator-oracle markets (section 8), bilateral trades between two portfolios (sections 2 and 8), and the funding hook (section 13).
- Trade and Withdraw need every open leg of the portfolio refreshed in the same slot. The client helper `withLegRefresh` adds the refresh instructions.
- Collateral must be a 6-decimal mint. Position quantity uses a scale of 10^6 per unit. Prices are E6.

## Goals / Non-Goals

**Goals:**

- Prove a trade on our own market on devnet before any other build work.
- Keep the number of dependencies and processes as small as possible.
- Keep every trust point visible: the index can be computed again, and the maker signs only what it checked.

**Non-Goals:**

- Decentralized liquidity. The maker desk is a trusted counterparty in this version.
- A full liquidation keeper. Low leverage and the maker limit hold the risk for the demo.

## Decisions

### D1. Engine: percolator-lean v2, operator-oracle market

We create a market with `oracleAuth` = the keeper key. The keeper pushes the index with `UpdateOracle` and passes funding in the same instruction.

- Alternative: the oracle adapter with a Custom FEED. Rejected: adapter-fed markets never get funding.
- Alternative: our own Anchor perp program. Rejected: too slow to build, and not verified like percolator-lean.

### D2. Liquidity: maker desk with co-signed bilateral trades

The server builds `[compute limit, refresh legs, Trade]` with the maker key as fee payer and as one owner, and the user as the other owner. The maker key signs the exact message. The user wallet adds its signature, and the server sends the transaction. A changed message makes the maker signature invalid. Because the maker pays every fee and rent, a user needs no devnet SOL. A limit per wallet stops spam.

- Alternative: OracleAmm or LimitMatcher through `TradeWithMatcher`. Rejected for now: more accounts and setup, and its pricing reads an adapter feed. It is the next step for decentralized liquidity.

### D3. Client: a pinned copy of seven files

We copy `abi.ts`, `constants.ts`, `instructions.ts`, `parsers.ts`, `refresh.ts`, `cluster.ts` and `mask.ts` from `aeyakovenko/percolator-cli` at commit `ab0c56d` into `vendor/percolator/`, with its Apache-2.0 license and a SOURCE.md. Their only external import is `@solana/web3.js`.

- The npm package named `percolator-cli` is a different project. Do not install it.
- A GitHub dependency does not work: the package ships only `dist/`, which no install script builds.

### D4. Index sources: Pyth on-chain and Binance history

- Live price: the Pyth SOL/USD price account on Solana mainnet, `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` (owner `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`). We read it with `getAccountInfo` on a mainnet RPC. We sign nothing there. It updates every 20 to 60 s.
- History for the bootstrap and the replay: Binance public market data, `GET https://data-api.binance.vision/api/v3/klines?symbol=SOLUSDT&interval=1h`, 1000 candles per request, no key.
- After the start, the keeper takes one close per hour from Pyth and publishes the full close list in the API.
- Rejected: Pyth Hermes and Benchmarks over HTTPS. On 2026-12-08 the price endpoints return 401 (Hermes) and 404 (Benchmarks history) without a key.
- The USDT and USD prices differ by a few bps. One return at the join has this basis. Its square is about 1% of one hourly variance at 60 vol, so the effect on the index is negligible.

We use `fetch` and no Pyth or Binance SDK. Thus no new packages for the index. The math lives in one pure module with a self-check test.

### D5. Index math

- Hourly EWMA of squared log returns, λ = 2^(-1/24). Index = 100 × sqrt(v × 8760).
- One rule for every interval Δ (in hours): v ← λ^Δ × v + (1 - λ^Δ) × r² / Δ. The settled value uses it with Δ = 1, or Δ = k across a gap of k hours.
- Live value inside the hour: the same rule with Δ = f, the elapsed part of the hour. At f = 1 it equals the next settled value. At f → 0 it equals the current settled value. Thus the mark has no jump at the hour boundary.
- Rejected: λ × v_settled + (1 - λ) × r_partial². It drops by a factor λ just after each close (about 1.4% of the index every hour), and a trader can trade that known drop.
- The settled value uses only the published hourly closes. Anyone can compute it again.

### D6. Market parameters

The program refuses parameters where the 5-slot move plus the liquidation fee is more than mmBps, or where mmBps + maxMoveBps > imBps. A volatility index can jump, so we take a wide per-slot step:

| Parameter | Value | Reason |
| --- | --- | --- |
| maxMoveBps | 500 | A 40% spike reaches the mark in about 16 slots (about 7 s). The program halves the step when two updates land in consecutive slots. |
| k5 (5-slot move) | 2800 bps | 5 × 500 + ceil(500² × 12 / 10000) |
| liquidation fee at k5 | 65 bps | 50 + ceil(50 × 2800 / 10000) |
| mmBps | 3000 | must be ≥ 2800 + 65 |
| imBps | 3500 | must be ≥ mmBps + maxMoveBps; max leverage ≈ 2.86x |
| tradeFeeBps | 10 | funding needs a trade fee > 0; fees go to the reward pot |
| maxStaleness | 9000 slots | the program maximum |
| funding cap | 100 bps per 8 h | the value the devnet smoke used; the client check confirms it |

The reward recipient, the insurance authority and the buffer authority are the maker key. On devnet this lets us take the funds back.

### D7. Funding from maker inventory

The maker is the counterparty for every trade, so open interest is always balanced. The useful signal is the maker net position. Funding = cap × min(1, |net| / limit). The side that the maker is against pays. Thus funding pays the maker to hold inventory and moves users toward the side the maker needs.

### D8. One server process

One Node process runs the keeper loop, the maker desk, the faucet, the HTTP API and the built web app. It stores the index history as JSON lines on disk. No database.

- Alternative: serverless functions. Rejected: the keeper needs a long-running loop.

### D9. The server builds every transaction

The browser only signs and sends. It gets account data from the server API, which decodes it with the vendored parsers. Thus the browser bundle needs only `@solana/web3.js` (to decode the transaction) and the wallet adapter. New portfolio accounts: the server makes the account keypair, signs `createAccount` with it, and does not keep it. The portfolio owner field, not the keypair, controls the portfolio.

### D10. Web stack

Vite, React and `@solana/wallet-adapter-react` with an empty wallet list. Wallet Standard finds Phantom and Solflare without wallet-specific packages. The index chart is our own SVG. No chart library.

## Risks / Trade-offs

- [The index is a public function of the Pyth price, so a fast trader can see a move before the keeper pushes it] → The keeper polls Hermes every 2 s. The desk refuses to sign when the mark differs from the live index by more than the per-slot step. The 10 bps fee makes small latency trades cost more than they win.
- [The maker desk and the keeper are trusted] → The index can be computed again from public data. The maker signs only the exact trade. The next version moves liquidity to a matcher and the insurance module.
- [percolator-lean is educational and not audited] → Devnet only. Every signing path checks the genesis hash.
- [No full liquidation keeper] → Low leverage (2.86x), maker limit, per-trade limit. A simple liquidation pass is an optional task.
- [Public devnet RPC can rate-limit or drop transactions] → RPC URL from an environment variable, retry with a fresh blockhash.
- [The devnet SOL faucet can need a CAPTCHA] → The user does that step. We need about 5 devnet SOL for the keys.
- [Hosting costs money] → Open question below. Local run works for development and the video.

## Migration Plan

This is the first deployment. Order: setup script (mint, Dex, markets, maker portfolio, manifest) → proof trade → server with keeper → web build. Rollback: a market is cheap, so a broken market is left alone and the setup creates a new one and writes it to the manifest.

## Open Questions

- Where to host the server so that judges can use the app until 2026-12-15. It does not change the specs or the tasks: the server is one process with a Dockerfile.
