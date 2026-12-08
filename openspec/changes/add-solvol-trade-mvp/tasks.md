# Tasks

## 1. Spike gate: one trade on our own market

If group 1 does not pass within 2 hours, stop and report. The fallback is the Chop weekly variance swap.

- [ ] 1.1 Check and install the base packages (`@solana/web3.js` pinned to a safe 1.98 release, `@solana/spl-token`, `tsx`, `typescript`) with pnpm. Verify: the lockfile pins exact versions, no install script ran, and `pnpm exec tsx --version` prints a version.
- [ ] 1.2 Copy the seven client files from `aeyakovenko/percolator-cli` at `ab0c56d` to `vendor/percolator/` with LICENSE and SOURCE.md. Verify: `pnpm exec tsc --noEmit` passes.
- [ ] 1.3 Make the devnet keys (keeper, maker) in `keys/` and fund them. Verify: a script prints at least 2 devnet SOL for each key.
- [ ] 1.4 Write the setup script: test USDC mint, Dex, live market, maker portfolio with 100,000 test USDC, manifest. Verify: the manifest exists, and the decoded market shows the D6 parameters and our oracle authority.
- [ ] 1.5 Write the proof-trade script: push an index value, open 1 unit long for a test trader against the maker. Verify: the trader leg is long 1 unit, the maker leg is short 1 unit, and the mark equals the pushed value.

## 2. Index

- [ ] 2.1 Write the pure index math (EWMA, live value, encoding) with a self-check test. Verify: `pnpm test` passes the vol-index scenarios (constant price, 60.0 ± 0.1, continuity, 61250000).
- [ ] 2.2 Read the Binance hourly closes and the Pyth on-chain live price, with the stale and confidence checks. Verify: a script prints the settled index, the live index and the time of the last close.

## 3. Keeper

- [ ] 3.1 Write the push loop: devnet guard, clamped steps per slot, update at least every 30 s. Verify: after 5 minutes on devnet, the oracle is never more than 100 slots old and the mark equals the index.
- [ ] 3.2 Add funding from the maker inventory, limited by the program cap and by the price step. Verify: a unit test of the funding function, and one devnet update with funding that moves the K values.
- [ ] 3.3 Record the history as JSON lines. Verify: after a restart, the API still returns the points from before it.

## 4. Server and maker desk

- [ ] 4.1 Write the HTTP server: `GET /api/market`, `GET /api/account`, and the static web files. Verify: `curl` returns the index, the mark and the funding.
- [ ] 4.2 Add the faucet with the 10-minute limit. Verify: a second `curl` within 10 minutes is refused with the next allowed time.
- [ ] 4.3 Add the onboarding transaction (new portfolio and deposit, one user signature). Verify: a script signs it with a test wallet, and the new portfolio holds the deposit.
- [ ] 4.4 Add the trade transaction with the size, exposure and stale-index checks and the maker co-signature. Verify: a unit test of the checks, and an open and a close on devnet from a test wallet.
- [ ] 4.5 Add the withdraw transaction. Verify: a test wallet withdraws its free collateral on devnet.

## 5. Web app

- [ ] 5.1 Check and install the web packages. Make the Vite and React shell with the wallet connection on devnet. Verify: Phantom connects in the browser and the app shows the address.
- [ ] 5.2 Add the index figure and the 24 h and 7 d chart, refreshed every 5 s. Verify: in the browser, the value changes without a reload.
- [ ] 5.3 Add the onboarding flow (test USDC, deposit). Verify: a new Phantom devnet wallet gets a funded portfolio in the browser.
- [ ] 5.4 Add the trade panel, the position view and close. Verify: open short and close in the browser; the PnL in the app matches the server.
- [ ] 5.5 Add the LP hedge calculator. Verify: V = 10,000, T = 30 days, I = 60 shows 1.23 units.

## 6. Replay

- [ ] 6.1 Pick the replay window by measurement (the largest 24-hour SOL drop in the last 12 months of Pyth hourly closes) and create the replay market. Verify: the manifest lists it, and a script prints the window and its drop.
- [ ] 6.2 Add the replay mode to the keeper (one past hour per 10 s, restart at the end). Verify: the replay index goes up by more than 30% inside the window.
- [ ] 6.3 Add the Replay switch to the app with the past date on screen. Verify: in the browser, every view changes to the replay market.

## 7. Ship

- [ ] 7.1 Optional: add a simple liquidation pass for under-margined portfolios. Verify: an under-margined test portfolio is liquidated on devnet.
- [ ] 7.2 Write the README: the product, the index formula, the addresses, how to run. Verify: a fresh clone runs by the README.
- [ ] 7.3 Add a Dockerfile and deploy to the host the user picks. Verify: the public URL serves the app and the index updates.
- [ ] 7.4 Write the demo script and record the demo. Verify: the video shows a live trade and the replay spike.
- [ ] 7.5 Run the final check `node "C:/Users/imm/Documents/Personal Folder/Secret/Learning/agent-harness/hooks/verify.mjs" --run`. Verify: it passes.

## Workflow follow-up

- The user makes the repository public and submits the entry before 2026-12-08 21:00 UTC.
- Archive this change after the submission.
