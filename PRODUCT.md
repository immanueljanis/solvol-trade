# Product

## Register

product (the trading app at /app); brand (the landing page at /)

## Users

Two groups use SolVol Trade on Solana devnet:

- Traders who have a view on how much a token will move, not on its direction. Example: before an unlock, a vote or a macro event they expect large moves; in a quiet week they expect calm.
- LPs and option sellers who lose money when a token moves a lot. They want a direct hedge against that risk.

The first users are hackathon judges. They open the app on a laptop, often with no devnet SOL, and decide in the first screen whether this is a real product. Everyone gets a gasless flow: test USDC from the faucet, one signature to deposit, one signature to trade.

## Product Purpose

SolVol Trade opens a new futures segment on Solana: perpetuals on realized volatility. Each market follows one token: SOL-VOL, JUP-VOL and JTO-VOL today, and any token whose Pyth price on Solana is less than one minute old can be next. Long VOL gains when the token moves a lot in either direction. Short VOL gains when it is calm. Each index is computed in public from Pyth prices, and the perps run on Toly's percolator-lean engine. Success: a judge understands "trade how much a token moves, not where it goes" in 10 seconds, and opens and closes a position in under a minute.

## Brand Personality

Precise, dense, editorial. Both surfaces use the style of the owner's Rollover project: a light #f5f5f5 base, black ink, one electric blue (#0700ff), dashed blue frames with small plus marks at the corners, Instrument Serif headings, Geist Mono text, and square black buttons that turn blue on hover. The app at /app is a perp trading terminal: a market header, a central interactive chart, the order form on the right, and tabs below for positions, hourly moves, oracle pushes, the LP hedge and the method. The landing page at / is the brand surface: a blue halftone classical figure in the hero, a large serif headline, and the live chart as its main figure. It speaks in plain words ("bet on shaking", "bet on calm", "how much a token moves") next to the standard trading labels, and shows the formula when asked. It is confident without hype.

## Anti-references

- Copies of another exchange's brand: its logo, name, exact colors or layout details beyond the standard terminal structure. The user rejected an early version as too close to the Hyperliquid trade screen (slate and mint, an order-book-like tape column).
- Marketing-page layouts for the trade screen: hero sections, big centered numbers, cards with icons.
- Glassmorphism, gradient text, glow and light beams. The user rejected a violet-black version with light beams and asked for the Rollover style.
- Trader jargon without explanation (vega, implied vol, basis, skew).
- 3D coins, mascots, renders that explain nothing.

## Design Principles

1. The index chart is the center of the screen. Everything else supports it.
2. Show the mechanism, not decoration: every visual element is real data (the trace, the hourly tremor, the funding).
3. Plain words first, formula one click away.
4. Earned familiarity for controls: standard inputs, buttons and states that a trader trusts.
5. Honest state: show devnet, staleness, maker limits and errors in plain words.

## Accessibility & Inclusion

WCAG 2.2 AA contrast for all text. Full keyboard use with visible focus. Every animation has a reduced-motion alternative. Gains and losses never depend on color alone: they carry a sign and a word.
