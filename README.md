# SolVol Trade

Volatility futures on Solana. SolVol Trade opens a new futures segment: perpetuals on realized volatility. Each market follows how much one token moves: SOL-VOL, JUP-VOL and JTO-VOL today, on Solana devnet. Spot pays when the price goes up, a perp pays when you call the direction, and a VOL perp pays when you call the size of the move.

- Long VOL gains when the token moves more than its index says, up or down.
- Short VOL gains when the token stays calmer than its index says.
- An LP in a token/USDC pool can hedge its exposure to large moves with long VOL.
- A token gets a market when its Pyth price on Solana is less than one minute old.

Live app: https://solvol-trade.vercel.app (landing) and https://solvol-trade.vercel.app/app (trade). Devnet only. Test USDC has no value.

## Try it

1. Open https://solvol-trade.vercel.app/app and connect a devnet wallet (Phantom or Solflare, set to devnet).
2. Click the faucet to get 1,000 test USDC. You do not need devnet SOL: the desk pays every fee.
3. Deposit with one signature.
4. Open long or short VOL with one more signature. Close it any time.
5. Your position shows on the chart: an entry line (when the desk knows the entry), a liquidation line, a bubble on each of your trades and a live PnL tag. Move the payoff slider in the order form to see the PnL of an order at another index level.
6. Click the market name (SOL-VOL) to open the market list and switch to JUP-VOL or JTO-VOL. The **Trades** tab lists every desk trade on the market, and **Leaderboard** shows the top 50 wallets by PnL.

## The index

Hourly SOL/USD closes go into an exponential average of squared log returns with a one-day half-life:

```
v ← λ·v + (1 − λ)·r²,   λ = 2^(−1/24)
SOL-VOL = 100 × √(8760 × v)
```

The result is a yearly volatility in points (60 means 60% a year). Between hourly closes the index moves with the live Pyth price. JUP-VOL and JTO-VOL use the same formula on JUP/USD and JTO/USD. The code is in `src/vol-index.ts`, with tests in `src/vol-index.test.ts`.

One unit pays 1 USDC per index point. If the index goes from 60 to 70, one unit of long VOL gains 10 USDC and one unit of short VOL loses 10 USDC, before fees and funding. Funding pays the less popular side.

LP hedge: a pool of V USD for T years at index I hedges with N = I × V × T / 40,000 units of long VOL. The landing page shows the live value for a $10,000 pool and 30 days.

## How it works

```
Pyth SOL, JUP, JTO / USD (mainnet) ──► keeper per market (src/keeper.ts) ──► percolator-lean oracle push (devnet)
Binance hourly closes (history)    ──┘       index = SOL-VOL, JUP-VOL, JTO-VOL

wallet ──► web app (web/) ──► desk API (src/server.ts) ──► builds the transaction, maker co-signs, desk pays fees
   ▲                                                    │
   └──────────── user signs ◄───────────────────────────┘ ──► /api/send relays it to devnet
```

- **Engine:** Anatoly Yakovenko's percolator-lean v2 program on devnet, `DHzXoAtjPckyz8t5HvdkESdPerGR7TUPeD1MHCKnj2Cw`. The TypeScript client in `vendor/percolator/` is an unchanged copy (Apache-2.0, see `vendor/percolator/SOURCE.md`).
- **Markets:** `live` (SOL-VOL), `jup` (JUP-VOL) and `jto` (JTO-VOL) follow the real indexes. Addresses are in `deployments/devnet.json`.
- **Prices:** live prices come only from the Pyth push accounts on Solana mainnet. These three feeds had an age under one minute when we measured them; BTC, ETH, WIF and BONK were hours or days old, so they are not markets here. Binance hourly klines give only the 30-day history at start, because the Pyth history APIs need a key.
- **Counterparty:** the desk maker takes the other side of each trade, up to a net 1,000 units on each market (`src/limits.ts`). Trades use the engine's bilateral trade with the maker as the other portfolio.
- **Keeper:** one keeper per market reads the price every 2 seconds. It pushes the index as the oracle price, with the funding from the maker inventory, when the index moves 0.05 points or more, and re-stamps it when it is 75 slots old.
- **Trades and leaderboard:** the desk records each trade it relays in `fills.jsonl` (`GET /api/fills?m=live`). `GET /api/leaderboard` reads every known portfolio and returns the top 50 by equity plus withdrawals minus deposits. A wallet shows when it has an open position or a PnL of at least 1 USDC either way. A fill records the mark read right after the trade confirmed.
- **Web:** React and Vite. The chart uses TradingView Lightweight Charts.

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

Fund the maker address with devnet SOL before `keys.ts`. The setup scripts write every address to `deployments/devnet.json`. `pnpm exec tsx scripts/fund-maker.ts 900000` adds test USDC to the maker portfolio; the hosted maker holds about 1,000,000.

Environment variables (all optional on a local run):

| Name | Use | Default |
| --- | --- | --- |
| `SOLANA_RPC_URL` | Devnet RPC. Use a dedicated one on a host: the public RPC limits each IP. | `https://api.devnet.solana.com` |
| `MAINNET_RPC_URL` | Mainnet RPC for the Pyth price accounts. | `https://api.mainnet-beta.solana.com` |
| `DESK_KEYS` | JSON `{ "maker": [64 bytes], "keeper": [...], "jup-keeper": [...], "jto-keeper": [...] }`. When set, the server reads the keys from it and does not use `keys/`. | not set |
| `DATA_DIR` | Folder for `accounts.json`, `fills.jsonl`, the close cache and the oracle history. | `data` |
| `PORT` | HTTP port. | `8787` |

## Checks

```
pnpm check                                   # typecheck and unit tests
pnpm exec tsx scripts/e2e.ts                 # devnet flow: faucet, deposit, open, close, withdraw (server must run)
API=https://solvol-trade.vercel.app pnpm exec tsx scripts/e2e.ts   # the same flow on the hosted app
```

## Deploy

- **API:** Railway, from the `Dockerfile`. Set `DESK_KEYS`, `DATA_DIR=/data`, `PORT=8080` and a dedicated `SOLANA_RPC_URL`, and mount a volume at `/data`. A dedicated `MAINNET_RPC_URL` is better too: three keepers read Pyth every 2 seconds.
- **Startup:** a market whose oracle key is missing from `DESK_KEYS`, or is not its oracle authority in the manifest, is logged and left out. The other markets still run.
- **Web:** Vercel, from `vercel.json`. Vercel serves `web/dist` and sends `/api/*` to the Railway service, so the browser calls one origin.

## Limits

- Devnet only. The server refuses every other cluster (genesis hash check in `vendor/percolator/cluster.ts`).
- The keeper is a trusted oracle: the server computes the index and pushes it with the keeper key.
- `data/accounts.json` is the only map from a wallet to its portfolio account. Keep the volume when you redeploy.
- The faucet gives 1,000 test USDC per wallet every 10 minutes. The desk builds at most 30 transactions per wallet per hour.
- The leaderboard and the trades feed know only the wallets and trades that went through this desk. The leaderboard counts PnL on every market, and it is play money: two wallets can trade against each other through the maker.
- The desk refuses trades when the market's price feed has not answered for 120 seconds, although the keeper keeps the oracle re-stamped.
- The liquidation line on the chart is an estimate for one position: it uses the equity of the whole account.
- A position's entry is the average of its fills in `fills.jsonl`. A fill's price is the mark read right after the trade confirmed, so it can be one keeper step off the price the engine used. When the fills do not add up to the size on chain (a fill the desk did not record, an ADL), the terminal shows no entry and no position PnL (the account value still counts the position). Each new fill records the size on chain before it, so the next trade corrects the size, and the entry is known again when the position is flat. A size read before a trade that is one trade stale, within 60 seconds of the previous fill, counts as stale and changes nothing. For 10 seconds after a trade the chain read may lag it, so the fills without the newest one also count as a match; in that window a lost fill can show the older entry.
- The public devnet RPC answers 429 under load. The server retries 3 times, then answers 503 with "The devnet RPC is busy. Try again in a few seconds."

## License

Apache-2.0 for the vendored percolator client (`vendor/percolator/LICENSE`). Charts by [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) (Apache-2.0).
