# Spec Delta

## Purpose

Defines the SOL-VOL index: the annualized realized volatility of SOL in vol points, computed from public SOL/USD prices so that anyone can compute it again.

## ADDED Requirements

### Requirement: Settled index from hourly closes
The system SHALL compute the settled index from SOL/USD hourly closes with an EWMA of squared log returns. The decay per hour is λ = 2^(-1/24) (half-life 24 hours). The index is 100 × sqrt(v × 8760), where v is the EWMA hourly variance.

#### Scenario: Constant price
- **WHEN** every hourly close in the window is the same price
- **THEN** the settled index goes toward 0 and never becomes negative

#### Scenario: Known volatility
- **GIVEN** hourly log returns that alternate +r and -r, with r = 0.6 / sqrt(8760)
- **WHEN** the EWMA has run for 30 days
- **THEN** the settled index is 60.0 ± 0.1

#### Scenario: Anyone can compute it again
- **WHEN** a third party runs the published formula on the hourly closes that the API publishes for the same window
- **THEN** the result is the same settled index to 6 decimal places

### Requirement: Live index inside the hour
The system SHALL compute the live variance as one EWMA step over the elapsed part f of the current hour: λ^f × v_settled + (1 - λ^f) × r_partial² / f. Here r_partial is the log return from the last hourly close to the latest Pyth price.

#### Scenario: Large move inside the hour
- **GIVEN** the settled index is 60
- **WHEN** the price is 3% above the last close, 30 minutes into the hour
- **THEN** the live index is 75.8 ± 0.1

#### Scenario: Continuity at the hour boundary
- **WHEN** an hour closes and the price does not move across the close
- **THEN** the live index just before the close, the new settled index and the live index just after the close differ by less than 0.01 vol points

### Requirement: Bootstrap from history
The system SHALL start the EWMA from at least 30 days of Binance SOLUSDT hourly closes. After the start, it SHALL add one close per hour from the Pyth SOL/USD account on Solana mainnet. It SHALL set the first variance to the mean squared return of the first 24 hours.

#### Scenario: Cold start
- **WHEN** the keeper starts with no saved state
- **THEN** it loads 30 days of hourly closes and computes the settled index before its first push

#### Scenario: Hourly close from Pyth
- **WHEN** an hour ends while the keeper runs
- **THEN** the keeper adds the last valid Pyth price of that hour as the close, with its publish time

#### Scenario: Gap in history
- **WHEN** an hourly close is missing
- **THEN** the return over the gap counts as one return across the full gap, and the decay applies once per hour of the gap

### Requirement: Stale or bad price
The system SHALL read the live price from the Pyth SOL/USD price account on Solana mainnet (read only, full verification level). It SHALL refuse a price that is older than 120 seconds or that has a confidence interval wider than 1% of the price.

#### Scenario: Stale Pyth price
- **WHEN** the latest Pyth publish time is more than 120 seconds old
- **THEN** the live index does not change and the system reports the price as stale

### Requirement: On-chain price encoding
The system SHALL encode the index as an unsigned integer with 6 decimals (vol points × 10^6) for the market price.

#### Scenario: Encode 61.25 vol points
- **WHEN** the index is 61.25
- **THEN** the encoded price is 61250000
