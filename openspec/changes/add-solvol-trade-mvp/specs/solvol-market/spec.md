# Spec Delta

## Purpose

Defines the SOL-VOL perp market on percolator-lean v2 devnet: its Dex, its test collateral, its risk parameters and the manifest that every other part reads.

## ADDED Requirements

### Requirement: Own Dex and test collateral
The setup SHALL create a test USDC mint with 6 decimals and a Dex on the percolator-lean v2 devnet program that uses this mint as collateral.

#### Scenario: Fresh setup
- **WHEN** the setup runs on devnet with no manifest
- **THEN** it creates the mint and the Dex and writes their addresses to the manifest

#### Scenario: Setup runs again
- **WHEN** the setup runs and the manifest already has a Dex
- **THEN** it reuses the Dex and does not create a second one

### Requirement: Market parameters
The market SHALL use: initial mark = the current settled index, initial margin 3500 bps, maintenance margin 3000 bps, liquidation fee 50 bps, trade fee 10 bps, maxMoveBps 500, minMm 1 USDC, maxStaleness 9000 slots and a funding cap. The oracle authority SHALL be the keeper key.

#### Scenario: Parameters pass the program checks
- **WHEN** the setup builds the CreateMarket instruction
- **THEN** the client check for invalid parameters returns no problem, and the program accepts the market

#### Scenario: Maximum leverage
- **WHEN** a trader opens a position with the minimum initial margin
- **THEN** the notional is at most 1 / 0.35 ≈ 2.86 times the collateral

### Requirement: Maker portfolio
The setup SHALL create a portfolio for the maker desk and deposit test USDC into it.

#### Scenario: Maker is funded
- **WHEN** the setup completes
- **THEN** the maker portfolio holds at least 100,000 test USDC of collateral

### Requirement: Manifest
The setup SHALL write a manifest with the cluster, the program IDs, the mint, the Dex, the vault, each market, the oracle authority and the maker portfolio. The manifest SHALL hold no secret keys.

#### Scenario: Other parts read the manifest
- **WHEN** the keeper, the server or the app starts
- **THEN** it reads every address from the manifest and none from code

### Requirement: Proof trade
The setup SHALL prove the market with one bilateral trade between a test trader and the maker portfolio at the pushed mark.

#### Scenario: Gate for the build
- **WHEN** the keeper key pushes an index value and the test trader opens 1 unit long against the maker
- **THEN** the trader's leg on the market is long 1 unit, the maker's leg is short 1 unit, and the market mark equals the pushed index
