# Product

## Register

product

## Users

Two groups use SolVol Trade on Solana devnet:

- Traders who have a view on how much SOL will move, not on its direction. Example: before an unlock, a vote or a macro event they expect large moves; in a quiet week they expect calm.
- LPs and option sellers who lose money when SOL moves a lot. They want a direct hedge against that risk.

The first users are hackathon judges. They open the app on a laptop, often with no devnet SOL, and decide in the first screen whether this is a real product. Everyone gets a gasless flow: test USDC from the faucet, one signature to deposit, one signature to trade.

## Product Purpose

SolVol Trade is a perpetual future on the realized volatility of SOL (the SOL-VOL index). Long VOL gains when SOL moves a lot in either direction. Short VOL gains when SOL is calm. The index is computed in public from Pyth SOL/USD prices, and the perp runs on Toly's percolator-lean engine. Success: a judge understands "trade how much SOL shakes" in 10 seconds, and opens and closes a position in under a minute.

## Brand Personality

Precise, calm, physical. The app is an instrument that measures the shaking of SOL, like a seismograph. It speaks in plain words ("shaking", "calm", "how much SOL moves") and shows the formula when asked. It is confident without hype.

## Anti-references

- Generic crypto trading dashboards: neon green and red, many small cards, tickers everywhere, order-book walls.
- Glassmorphism, gradient text, decorative glow.
- Trader jargon without explanation (vega, implied vol, basis, skew).
- 3D coins, mascots, renders that explain nothing.

## Design Principles

1. One live figure per screen: the index trace is the product. Everything else supports it.
2. Show the mechanism, not decoration: every visual element is real data (the trace, the hourly tremor, the funding).
3. Plain words first, formula one click away.
4. Earned familiarity for controls: standard inputs, buttons and states that a trader trusts.
5. Honest state: show devnet, staleness, maker limits and errors in plain words.

## Accessibility & Inclusion

WCAG 2.2 AA contrast for all text. Full keyboard use with visible focus. Every animation has a reduced-motion alternative. Gains and losses never depend on color alone: they carry a sign and a word.
