# Spec Delta

## Purpose

The web app where a user sees SOL volatility, trades it long or short with a devnet wallet, and sizes a hedge for an LP position.

## ADDED Requirements

### Requirement: Wallet connection
The app SHALL connect Phantom and Solflare through the wallet standard and SHALL use devnet only.

#### Scenario: Connect Phantom
- **WHEN** a user with Phantom clicks Connect and approves
- **THEN** the app shows the short wallet address and the test USDC balance

#### Scenario: No wallet
- **WHEN** the browser has no Solana wallet
- **THEN** the app shows the index and the chart, and the trade button tells the user to install a wallet

### Requirement: Onboarding
The app SHALL let a new user get test USDC, create a portfolio and deposit collateral, with one wallet signature for the portfolio and the deposit.

#### Scenario: First trade from zero
- **WHEN** a new user connects, clicks "Get test USDC" and then "Deposit 500"
- **THEN** the user has a portfolio with 500 test USDC of collateral after one signature

### Requirement: Index display
The app SHALL show the live index as the main figure, its change over 24 hours, and a chart of the index over 24 hours and 7 days.

#### Scenario: Index updates
- **WHEN** the keeper pushes a new value
- **THEN** the app shows it within 5 seconds without a page reload

### Requirement: Open and close a position
The app SHALL let a user open long or short VOL by size in USDC, show the margin it needs, the estimated liquidation index and the current funding before signing, and close all or part of a position.

#### Scenario: Open short
- **WHEN** a user with 500 USDC of collateral enters 1,000 USDC short and confirms
- **THEN** the wallet asks for one signature, and after it the position shows short with the entry index

#### Scenario: Not enough margin
- **WHEN** the user enters a size that needs more initial margin than the free collateral
- **THEN** the confirm button is disabled and the app shows the maximum size

#### Scenario: Close
- **WHEN** the user closes a position
- **THEN** the realized PnL moves into the collateral and the app shows it

### Requirement: Position view
The app SHALL show for each position: side, size, entry index (when the desk's fills match the size on chain), mark, unrealized PnL, funding paid or received, and margin health.

#### Scenario: Volatility goes up
- **WHEN** the mark goes up by 5 vol points on a 10-unit long
- **THEN** the unrealized PnL shows +50 USDC before fees and funding

### Requirement: LP hedge calculator
The app SHALL estimate a VOL hedge for an LP position. For pool value V in USDC, horizon T in years and index I, the hedge is N = I × V × T / 40000 units long. The app SHALL label it as an estimate and show the formula.

#### Scenario: Example
- **WHEN** the user enters V = 10,000 USDC, T = 30 days and the index is 60
- **THEN** the app shows a hedge of 1.23 units long, about 74 USDC of notional
