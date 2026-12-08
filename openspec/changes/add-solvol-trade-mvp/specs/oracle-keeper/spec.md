# Spec Delta

## Purpose

Keeps the SOL-VOL market mark equal to the live index and moves funding between longs and shorts, inside the limits of the percolator-lean market.

## ADDED Requirements

### Requirement: Devnet only
The keeper SHALL check the RPC genesis hash before its first signature and SHALL stop if the cluster is not devnet.

#### Scenario: Mainnet RPC
- **WHEN** the keeper starts with a mainnet RPC URL
- **THEN** it stops before it signs anything and prints the cluster it found

### Requirement: Mark follows the index
The keeper SHALL push the live index to the market as the oracle price. When the index is further from the mark than the market's per-slot limit (maxMoveBps), it SHALL move the mark one clamped step per slot until the mark equals the index.

#### Scenario: Small change
- **WHEN** the live index differs from the mark by less than the per-slot limit
- **THEN** one update sets the mark to the index

#### Scenario: Volatility spike
- **WHEN** the live index is 40% above the mark and maxMoveBps is 500
- **THEN** the keeper sends clamped updates in consecutive slots, and the mark equals the index after at most 8 updates

### Requirement: Fresh oracle
The keeper SHALL update the oracle at least every 30 seconds, also when the index does not change, so that the market never reaches its staleness limit while the keeper runs.

#### Scenario: Calm market
- **WHEN** the index does not change for 5 minutes
- **THEN** the market's last oracle slot is never more than 100 slots old

### Requirement: Funding from maker inventory
The keeper SHALL pass funding with each update. The side that the maker desk is against pays. The amount is the market cap × min(1, |maker net position| / maker limit). It SHALL never pass more than the cap the program allows for that update.

#### Scenario: Users are net long
- **WHEN** the maker desk is net short 50% of its limit
- **THEN** the update carries funding with the long side paying, at 50% of the cap

#### Scenario: Balanced book
- **WHEN** the maker desk net position is 0
- **THEN** the update carries no funding

#### Scenario: Price step and funding together
- **WHEN** the price step and the funding together would be more than mark × maxMoveBps
- **THEN** the keeper lowers the funding so that the update is valid

### Requirement: Index history
The keeper SHALL record each pushed value with its time, slot, mark and funding. It SHALL keep at least 7 days of points for the app chart.

#### Scenario: Restart
- **WHEN** the keeper restarts
- **THEN** the history from before the restart is still available
