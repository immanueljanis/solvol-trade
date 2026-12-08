# SolVol Trade

**Trade how much a token moves.** Perpetual futures on realized volatility, on Solana devnet.

[Live app](https://solvol-trade.vercel.app) · [Trade now](https://solvol-trade.vercel.app/app) · [Engine on Explorer](https://explorer.solana.com/address/DHzXoAtjPckyz8t5HvdkESdPerGR7TUPeD1MHCKnj2Cw?cluster=devnet) · [Deployed addresses](#deployed-addresses-devnet) · [Run it locally](#run-it-locally)

![The SolVol Trade app: the SOL-VOL chart with an open long, its entry line and live PnL tag, the order form and the account panel](docs/screenshot.jpg)

Devnet only. Gasless: the desk pays every fee. Three markets: SOL-VOL, JUP-VOL and JTO-VOL. 62 unit tests and an end-to-end check on devnet.

## TL;DR

- SolVol Trade opens a new futures segment on Solana: perpetuals on realized volatility (VOL perps).
- Each market follows a VOL index: the yearly volatility of one token, in points, from Pyth prices on Solana.
- Long VOL gains when the token moves more than its index says, up or down. Short VOL gains when the token stays calmer.
- One unit pays 1 USDC per index point.
- Trades settle on Anatoly Yakovenko's percolator-lean perp engine. We wrote no new Solana program: we create the markets and trade through percolator-lean's own instructions.
- A new wallet needs no SOL. The faucet gives test USDC, and the desk pays the transaction fees.

## The problem

Spot pays when the price goes up. A perp pays when you call the direction. On Solana, no product lets you trade the size of a move.

The people who lose the most on large moves have no hedge for them. A liquidity provider (LP) in a token/USDC pool loses value when the price moves in either direction. This loss is loss-versus-rebalancing (LVR), about σ²/8 of the pool value per year. A direction hedge cannot cover a loss that comes from both directions.

## What we built

| | Spot | Perp | VOL perp |
| --- | --- | --- | --- |
| You gain when | the price goes up | you call the direction | you call the size of the move |
| One unit is | one token | one token | 1 USDC per index point |

- **VOL index** for SOL, JUP and JTO. It settles each hour and moves with the live Pyth price between hourly closes.
- **Three markets on percolator-lean.** The engine holds the collateral, checks the margin, takes the fees and applies the funding.
- **One keeper per market.** It pushes the index into the engine as the oracle price.
- **Maker desk.** It takes the other side of each trade and pays the fees. Every trade is a real devnet transaction that the trader signs.
- **Trading app.** A chart with the entry line, the liquidation line, a bubble for each trade and a live PnL tag. Also a payoff slider, a positions table, a Trades feed, a Leaderboard and a market picker.
- **LP hedge calculator.** It sizes a long VOL hedge for a pool and puts it in the order form with one click.

## How it works

```
Pyth SOL, JUP, JTO / USD (mainnet) ──► keeper per market (src/keeper.ts) ──► percolator-lean oracle push (devnet)
Binance hourly closes (history)    ──┘       index = SOL-VOL, JUP-VOL, JTO-VOL

wallet ──► web app (web/) ──► desk API (src/server.ts) ──► builds the transaction, maker co-signs, desk pays fees
   ▲                                                    │
   └──────────── user signs ◄───────────────────────────┘ ──► /api/send relays it to devnet
```

1. **Price.** The keeper of each market reads the Pyth push account of its token on Solana mainnet every 2 seconds.
2. **Index.** The keeper adds the live price to the hourly variance and computes the VOL index (`src/vol-index.ts`).
3. **Oracle push.** When the index moves 0.05 points or more, the keeper pushes it into the market as the oracle price. The push also carries the funding rate from the maker inventory. When the price is 75 slots old, the keeper pushes it again. The engine limits the move of one push (`maxMoveBps`), so the keeper steps toward the index inside that limit (`src/oracle.ts`).
4. **Order.** The trader sets long or short and a size. The desk API checks the size, the maker limit and the index age (`src/desk.ts`). Then it builds a bilateral trade with the maker portfolio as the other side. The maker co-signs and pays the fee.
5. **Signature.** The wallet signs, and the desk relays the transaction to devnet (`POST /api/send`). When the RPC node answers "Blockhash not found", the desk sends the transaction again while its blockhash is valid (`src/chain.ts`).
6. **Settlement.** The engine changes the position and the margin on chain. The desk records the fill in `fills.jsonl`, and the app shows the position on the chart.

The first deposit is one transaction. It creates the trader's portfolio on the engine and moves the collateral in.

## The index

Hourly closes go into an exponential average of squared log returns with a one-day half-life:

```
v ← λ·v + (1 − λ)·r²,   λ = 2^(−1/24)
SOL-VOL = 100 × √(8760 × v)
```

The result is a yearly volatility in points: 60 means 60% a year. Between hourly closes the index moves with the live Pyth price. JUP-VOL and JTO-VOL use the same formula on JUP/USD and JTO/USD. The code is in `src/vol-index.ts`, with tests in `src/vol-index.test.ts`.

One unit pays 1 USDC per index point. If the index goes from 60 to 70, one unit of long VOL gains 10 USDC and one unit of short VOL loses 10 USDC, before fees and funding. Funding pays the less popular side.

**LP hedge.** A constant-product pool of V USD loses about σ²/8 of V per year to LVR. For a small change in σ over T years, that loss changes by σ·V·T/4. One unit of long VOL gains 100 USDC per unit of σ. Thus a pool of V USD for T years at index I hedges with:

```
N = I × V × T / 40,000   units of long VOL
```

For a $10,000 pool over 30 days at an index of 60, N is about 1.2 units. The landing page shows the live value. The code is in `web/src/Hedge.tsx`.

## Market parameters

Each market has the same settings (`scripts/setup.ts` and `src/limits.ts`).

| Setting | Value |
| --- | --- |
| Contract | 1 USDC per index point |
| Initial margin | 35% of the notional (about 2.8x leverage at most) |
| Maintenance margin | 30% of the notional |
| Trade fee | 0.1% (10 bps) |
| Liquidation fee | 0.5% (50 bps) |
| Funding cap | 1% (100 bps) per 8 hours |
| Trade size | 0.1 to 100 units |
| Maker net position limit | 1,000 units on each market |
| Oracle push | on a 0.05-point move, and again at 75 slots old |
| Stale index refusal | price feed older than 120 s, or oracle older than 150 slots |

## Deployed addresses (devnet)

All addresses are also in `deployments/devnet.json`.

| Account | Address |
| --- | --- |
| percolator-lean v2 program | [`DHzXoAtjPckyz8t5HvdkESdPerGR7TUPeD1MHCKnj2Cw`](https://explorer.solana.com/address/DHzXoAtjPckyz8t5HvdkESdPerGR7TUPeD1MHCKnj2Cw?cluster=devnet) |
| SOL-VOL market (`live`) | [`DDeXz5i9LEGSKREZVwsWDFUL4X4JwEjBB8avxYHtQmdU`](https://explorer.solana.com/address/DDeXz5i9LEGSKREZVwsWDFUL4X4JwEjBB8avxYHtQmdU?cluster=devnet) |
| JUP-VOL market (`jup`) | [`HBRL1vp5W3vDSkAqSPJ6ukRpFn7z1BbHUPbm9r1pqZYa`](https://explorer.solana.com/address/HBRL1vp5W3vDSkAqSPJ6ukRpFn7z1BbHUPbm9r1pqZYa?cluster=devnet) |
| JTO-VOL market (`jto`) | [`FYXdzffUJ8MFSVf2wc8fDuaupHtnj9u1ZrPmYKizDYcU`](https://explorer.solana.com/address/FYXdzffUJ8MFSVf2wc8fDuaupHtnj9u1ZrPmYKizDYcU?cluster=devnet) |
| Test USDC mint | [`BJfNiPoRE2hLkdmta84jVATRkTr8b2aWUY9rvcxLKRaJ`](https://explorer.solana.com/address/BJfNiPoRE2hLkdmta84jVATRkTr8b2aWUY9rvcxLKRaJ?cluster=devnet) |
| Dex | [`A4zpnYHbtFeRV94bNeB2MLLQEL4jTtGaNF3ajE5Cw7Jj`](https://explorer.solana.com/address/A4zpnYHbtFeRV94bNeB2MLLQEL4jTtGaNF3ajE5Cw7Jj?cluster=devnet) |
| Collateral vault | [`6V4vgGKL8N3CU5wvSHyLudWCDeCRDDemeARKdtPAWDzC`](https://explorer.solana.com/address/6V4vgGKL8N3CU5wvSHyLudWCDeCRDDemeARKdtPAWDzC?cluster=devnet) |
| Maker owner | [`EsZNcQLtt1tjzPxTrHkdRxN9uQvYzB52Rdbt2ZhB1PZE`](https://explorer.solana.com/address/EsZNcQLtt1tjzPxTrHkdRxN9uQvYzB52Rdbt2ZhB1PZE?cluster=devnet) |
| Maker portfolio | [`7hfyE9kCqnXC8ky9LNK1VkFzAeM8GDd1vgNL29GmEYzs`](https://explorer.solana.com/address/7hfyE9kCqnXC8ky9LNK1VkFzAeM8GDd1vgNL29GmEYzs?cluster=devnet) |

The oracle authority of each market is the keeper key of that market. The `oracleAuth` field in `deployments/devnet.json` gives each address.

| Pyth push account (Solana mainnet) | Address |
| --- | --- |
| SOL/USD | `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` |
| JUP/USD | `7dbob1psH1iZBS7qPsm3Kwbf5DzSXK8Jyg31CTgTnxH5` |
| JTO/USD | `7ajR2zA4MGMMTqRAVjghTKqPPn4kbrj3pYkAVRVwTGzP` |

## Built on Solana

- **percolator-lean v2.** Portfolios, margin, fees, funding, the bilateral trade and the oracle push all run in this engine. The TypeScript client in `vendor/percolator/` is an unchanged copy (Apache-2.0, see `vendor/percolator/SOURCE.md`).
- **Pyth push feeds.** Live prices come only from the Pyth push accounts on Solana mainnet. These three feeds were less than one minute old when we measured them. BTC, ETH, WIF and BONK were hours or days old, so they are not markets here.
- **SPL Token.** The test USDC mint and the collateral vault.
- **Wallet standard.** The app connects Phantom, Solflare or any other wallet-standard wallet on devnet through `@solana/wallet-adapter-react`.

**Why Solana.** A VOL perp is only fair when its index stays current. The keeper pushes the index each time it moves 0.05 points, and each push is one transaction at 5,000 lamports. The prices come from Pyth feeds that publish on Solana itself. On a chain with slow or costly transactions, the index would lag the market, and the funding would be wrong.

## Try it (2 minutes)

1. Open https://solvol-trade.vercel.app/app and connect a devnet wallet (Phantom or Solflare, set to devnet).
2. Click **Get 1,000 test USDC**. You do not need devnet SOL: the desk pays every fee.
3. Deposit with one signature.
4. Open long or short VOL with one more signature. Close it at any time.
5. Look at the chart: an entry line, a liquidation line, a bubble on each of your trades and a live PnL tag. Move the payoff slider in the order form to see the PnL of an order at a different index level.
6. Click "View on explorer" in the toast to see the transaction on Solana Explorer.
7. Click the market name (SOL-VOL) to open the market list and change to JUP-VOL or JTO-VOL. The **Trades** tab lists every desk trade on the market. **Leaderboard** shows the top 50 wallets by PnL.
8. Open the **LP hedge** tab, type a pool size and a number of days, and click **Use this size** to put the hedge in the order form. The **Oracle** tab shows the keeper's pushes, and **How the index works** shows the method.

## Run it locally

Requirements: Node 22 or later, pnpm 11.

```
pnpm install
pnpm exec tsx scripts/keys.ts            # makes the keys in keys/ when missing, then tops up every keeper from the maker
pnpm exec tsx scripts/setup.ts live      # creates the test USDC mint, the dex, the maker portfolio and the live market
pnpm exec tsx scripts/setup.ts jup       # creates the JUP-VOL market (and jto for JTO-VOL)
pnpm build                               # builds the web app into web/dist
pnpm start                               # desk API, keepers and the web app on http://localhost:8787
pnpm dev:web                             # web app with hot reload on http://localhost:5173 (sends /api to 8787)
```

Fund the maker address with devnet SOL before `keys.ts`. The setup scripts write every address to `deployments/devnet.json`. `pnpm exec tsx scripts/fund-maker.ts 900000` adds test USDC to the maker portfolio. The hosted maker holds about 1,000,000 test USDC.

Environment variables (all optional on a local run):

| Name | Use | Default |
| --- | --- | --- |
| `SOLANA_RPC_URL` | Devnet RPC. Use a dedicated one on a host: the public RPC limits each IP. | `https://api.devnet.solana.com` |
| `MAINNET_RPC_URL` | Mainnet RPC for the Pyth price accounts. | `https://api.mainnet-beta.solana.com` |
| `DESK_KEYS` | JSON `{ "maker": [64 bytes], "keeper": [...], "jup-keeper": [...], "jto-keeper": [...] }`. When set, the server reads the keys from it and does not use `keys/`. | not set |
| `DATA_DIR` | Folder for `accounts.json`, `fills.jsonl`, the close cache and the oracle history. | `data` |
| `PORT` | HTTP port. | `8787` |

### Desk API

| Route | Use |
| --- | --- |
| `GET /api/market?m=live` | Index, mark, funding and market settings |
| `GET /api/closes?m=live` | Hourly closes for the chart |
| `GET /api/account` | A wallet's collateral, positions and entries |
| `GET /api/fills?m=live` | The desk trades on a market |
| `GET /api/leaderboard` | The top 50 wallets by PnL |
| `POST /api/faucet` | 1,000 test USDC to a wallet |
| `POST /api/tx/onboard` | The deposit transaction, to sign |
| `POST /api/tx/trade` | The trade transaction, co-signed by the maker, to sign |
| `POST /api/tx/withdraw` | The withdraw transaction, to sign |
| `POST /api/send` | Relays a signed transaction to devnet |

## Repository map

| Path | Content |
| --- | --- |
| `src/vol-index.ts` | The VOL index: hourly variance, live variance, points |
| `src/prices.ts` | Pyth push account reads and Binance hourly closes |
| `src/keeper.ts`, `src/oracle.ts` | The keeper loop, the push rules and the step toward the index |
| `src/desk.ts`, `src/limits.ts` | The maker desk's trade checks and limits |
| `src/txs.ts`, `src/chain.ts` | Transaction builders, sends and the resend on "Blockhash not found" |
| `src/position.ts` | Positions and entries from the chain and the fills |
| `src/server.ts` | The desk API, the faucet, the relay and the leaderboard |
| `web/src/` | The React app: landing page, chart, order form, positions, LP hedge |
| `scripts/` | Setup, keys, maker funding, the end-to-end check |
| `vendor/percolator/` | The percolator-lean TypeScript client (unchanged copy) |
| `deployments/devnet.json` | Every deployed address |
| `openspec/` | The spec and the task list of this build |

## Checks

```
pnpm check                                   # typecheck and unit tests (62 tests)
pnpm exec tsx scripts/e2e.ts                 # devnet flow: faucet, deposit, open, close, withdraw (server must run)
API=https://solvol-trade.vercel.app pnpm exec tsx scripts/e2e.ts   # the same flow on the hosted app
```

## Deploy

- **API:** Railway, from the `Dockerfile`. Set `DESK_KEYS`, `DATA_DIR=/data`, `PORT=8080` and a dedicated `SOLANA_RPC_URL`, and mount a volume at `/data`. A dedicated `MAINNET_RPC_URL` is also better: three keepers read Pyth every 2 seconds.
- **Startup:** when a market's oracle key is missing from `DESK_KEYS`, or is not the oracle authority in the manifest, the server logs the market and leaves it out. The other markets still run.
- **Web:** Vercel, from `vercel.json`. Vercel serves `web/dist` and sends `/api/*` to the Railway service, so the browser calls one origin.

## Trust model and limits

- Devnet only. The server refuses every other cluster (genesis hash check in `vendor/percolator/cluster.ts`). Test USDC has no value.
- The keeper is a trusted oracle. The server computes the index and pushes it with the keeper key. The engine limits the size of each push, but it does not check the index.
- The maker desk is the only counterparty. Its net position on each market stays at 1,000 units or less.
- `data/accounts.json` is the only map from a wallet to its portfolio account. Keep the volume when you redeploy.
- The faucet gives 1,000 test USDC per wallet every 10 minutes. The desk builds at most 30 transactions per wallet per hour.
- A trader closes one side before opening the other side on the same market.
- The leaderboard and the Trades feed know only the wallets and trades that went through this desk. The leaderboard counts PnL on every market, and it is play money: two wallets can trade against each other through the maker. A wallet shows when it has an open position or a PnL of at least 1 USDC either way.
- The desk refuses trades when the market's price feed has not answered for 120 seconds, but the keeper keeps the oracle re-stamped.
- The liquidation line on the chart is an estimate for one position: it uses the equity of the whole account.
- A position's entry is the average of its fills in `fills.jsonl`. A fill's price is the mark read right after the trade confirmed, so it can be one keeper step off the price the engine used. When the fills do not add up to the size on chain (a fill the desk did not record, an ADL), the app shows no entry and no position PnL. The account value still counts the position. Each new fill records the size on chain before it, so the next trade corrects the size, and the entry is known again when the position is flat. A size read before a trade that is one trade stale, within 60 seconds of the previous fill, counts as stale and changes nothing. For 10 seconds after a trade the chain read can lag it, so the fills without the newest one also count as a match. In that window a lost fill can show the older entry.
- The public devnet RPC answers 429 under load. The server tries again 3 times, then answers 503 with "The devnet RPC is busy. Try again in a few seconds."

## What's next

- **On-chain index.** Compute the VOL index in a Solana program from the Pyth accounts, so that traders do not have to trust the keeper key.
- **More makers.** Let other makers quote through the engine's matcher programs, so that the desk is not the only counterparty.
- **More markets.** Add a token when its Pyth push feed on Solana stays less than one minute old.
- **Mainnet.** Go to mainnet with real USDC after the on-chain index and an audit.

## License and open-source components

- The percolator-lean TypeScript client in `vendor/percolator/` is Apache-2.0 (`vendor/percolator/LICENSE`), copied from aeyakovenko/percolator-cli.
- Charts by [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) (Apache-2.0).
