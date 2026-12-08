# Spec Delta

## Purpose

Gives every user trade a counterparty: the maker desk takes the other side at the mark, co-signs only the exact trade it checked, and keeps its own risk inside fixed limits.

## ADDED Requirements

### Requirement: Co-signed trade
The desk SHALL build the bilateral trade transaction with the maker key as fee payer and as the counterparty owner, sign it, and return it for the user wallet to sign as the other owner. The transaction SHALL hold only the compute limit, the leg refresh and the trade instructions.

#### Scenario: User opens long
- **WHEN** a user with a funded portfolio asks to open 2 units long
- **THEN** the desk returns a transaction with the refresh and trade instructions, signed by the maker, that needs only the user signature

#### Scenario: Changed transaction
- **WHEN** the user changes any instruction of the returned transaction before signing
- **THEN** the maker signature is not valid and the network rejects the transaction

### Requirement: Exposure limit
The desk SHALL refuse a trade that makes the absolute maker net position larger than the maker limit. It SHALL accept a trade that makes the net position smaller.

#### Scenario: Limit reached
- **WHEN** the maker is short 95% of its limit and a user asks to open long 10% of the limit
- **THEN** the desk refuses with the reason "maker limit" and the size it can accept

#### Scenario: Trade that reduces risk
- **WHEN** the maker is short 95% of its limit and a user asks to open short
- **THEN** the desk accepts the trade

### Requirement: Trade size limits
The desk SHALL refuse a trade smaller than 0.1 unit or larger than the per-trade maximum (100 units).

#### Scenario: Too large
- **WHEN** a user asks for more than the per-trade maximum
- **THEN** the desk refuses with the reason "size" and the maximum

### Requirement: Fresh market only
The desk SHALL refuse to sign when the market mark is more than 60 seconds old or differs from the live index by more than maxMoveBps.

#### Scenario: Keeper is down
- **WHEN** the last oracle update is 2 minutes old
- **THEN** the desk refuses with the reason "stale index"

### Requirement: Gasless user transactions
The desk SHALL pay the fee and the rent of every user transaction it builds (onboarding, trade, withdraw), so that a user needs no devnet SOL. It SHALL refuse more than 30 transactions per wallet per hour.

#### Scenario: Wallet with no SOL
- **WHEN** a wallet with 0 devnet SOL signs an onboarding transaction from the desk
- **THEN** the transaction lands and the maker key pays its fee and rent

#### Scenario: Spam
- **WHEN** a wallet asks for a 31st transaction within one hour
- **THEN** the desk refuses with the reason "rate limit"

### Requirement: Test USDC faucet
The desk SHALL mint 1,000 test USDC to a wallet on request, at most once per wallet per 10 minutes.

#### Scenario: Second request too soon
- **WHEN** a wallet asks again 2 minutes after a faucet mint
- **THEN** the desk refuses and returns the time when the wallet can ask again
