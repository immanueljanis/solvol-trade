# Spec Delta

## Purpose

Lets a user or a judge see a real volatility spike in minutes: a past window of Pyth SOL/USD prices drives a second demo market at high speed with the same index math.

## ADDED Requirements

### Requirement: Replay market
The setup SHALL create a second market, SOL-VOL Replay, with the same parameters as the live market and its own oracle authority.

#### Scenario: Two markets
- **WHEN** the setup completes
- **THEN** the manifest lists the live market and the replay market with different addresses

### Requirement: Replay feed
The replay keeper SHALL read a fixed past window of Pyth hourly closes and SHALL push the index for one past hour every 10 seconds, with the same index math and the same push rules as the live keeper.

#### Scenario: Stress window
- **WHEN** the replay runs over a window that holds a SOL drop of more than 15% in one day
- **THEN** the replay index goes up by more than 30% inside that window

#### Scenario: End of window
- **WHEN** the replay reaches the last hour of the window
- **THEN** it starts again from the first hour and the app shows "replay restarted"

### Requirement: Clear labels
The app SHALL show the replay market only behind a "Replay" switch, with the past date and time of the current replay hour on screen.

#### Scenario: User switches to replay
- **WHEN** the user turns on the Replay switch
- **THEN** every index, chart and position view shows the replay market and the past date of the replay hour
