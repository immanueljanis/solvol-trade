import { useState } from "react";
import type { AccountView, MarketView } from "./api";
import { fmt2, fmtSigned, fmtUsd, fmtVol, noFunding } from "./format";
import { MARKETS } from "./markets";

type Side = "long" | "short";
type Props = {
  market: MarketView | null;
  account: AccountView | null;
  connected: boolean;
  busy: string | null;
  side: Side;
  notional: string;
  setSide: (s: Side) => void;
  setNotional: (n: string) => void;
  onOpen: (side: Side, qty: number) => void;
  onConnect: () => void;
};

/** The single-position liquidation index for collateral c, quantity q at mark m and maintenance rate mm, or null. */
export function liquidationIndex(side: Side, c: number, q: number, m: number, mm: number): number | null {
  if (q <= 0) return null;
  const l = side === "long" ? (q * m - c) / (q * (1 - mm)) : (c + q * m) / (q * (1 + mm));
  return l > 0 ? l : null;
}

/**
 * The order form: long or short VOL against the maker desk, with margin, fee, funding and liquidation shown before
 * signing, and a payoff check: move the slider to an index level and read this order's PnL there, before funding.
 */
export function TradePanel({ market, account, connected, busy, side, notional, setSide, setNotional, onOpen, onConnect }: Props) {
  const m = market?.mark ?? 0;
  const im = (market?.params.imBps ?? 3500) / 1e4;
  const mm = (market?.params.mmBps ?? 3000) / 1e4;
  const fee = (market?.params.tradeFeeBps ?? 10) / 1e4;
  const p = account?.portfolio ?? null;
  const pos = p?.positions.find((x) => x.market === market?.name) ?? null;
  const n = Number(notional) || 0;
  const qty = m > 0 ? n / m : 0;
  const maxNotional = p ? Math.max(0, Math.floor(p.free / (im + fee))) : 0;
  const share = maxNotional > 0 ? Math.min(100, Math.round((n / maxNotional) * 100)) : 0;
  const liq = p ? liquidationIndex(side, p.equity - n * fee, qty + (pos && pos.side === side ? Math.abs(pos.qty) : 0), m, mm) : null;
  const opposite = pos && pos.side !== side;
  const stale = market ? market.oracleAgeSlots > 150 : false;
  const { ticker, asset } = MARKETS[market?.name ?? "live"];
  const [movePct, setMovePct] = useState(20);
  const target = m * (1 + movePct / 100);
  const payoff = (side === "long" ? 1 : -1) * qty * (target - m) - n * fee;
  const liquidated = liq !== null && qty > 0 && (side === "long" ? target <= liq : target >= liq);

  let blocker: string | null = null;
  if (!p) blocker = "Deposit collateral first";
  else if (opposite) blocker = `Close your ${pos!.side} position first`;
  else if (n <= 0) blocker = "Enter a size";
  else if (n > maxNotional) blocker = "Not enough free collateral";
  else if (stale) blocker = "Index update delayed, try again soon";

  const funding = market?.funding;
  const fundingText = !funding || noFunding(funding) ? "None now" : `${funding.payer === "longs" ? "Longs" : "Shorts"} pay ${fmt2(funding.bpsPer8h / 100)}% / 8h`;

  return (
    <section aria-labelledby="trade-h" style={{ display: "grid", gap: 10 }}>
      <h2 id="trade-h" className="sr-only">Trade {asset} volatility</h2>
      <div className="sides" role="group" aria-label="Side">
        <button className="long" aria-pressed={side === "long"} onClick={() => setSide("long")}>Long VOL</button>
        <button className="short" aria-pressed={side === "short"} onClick={() => setSide("short")}>Short VOL</button>
      </div>
      <p className="hint">{side === "long" ? `Bet on shaking: gains if ${asset} moves more than the index says.` : `Bet on calm: gains if ${asset} moves less than the index says.`}</p>
      <div className="kvs">
        <div className="kv"><span>Available to trade</span><span>{p ? `${fmtUsd(p.free)} USDC` : "–"}</span></div>
        <div className="kv"><span>Current position</span><span className={pos ? (pos.side === "long" ? "up" : "down") : ""}>{pos ? `${pos.side === "long" ? "+" : "−"}${fmt2(Math.abs(pos.qty))} units` : "None"}</span></div>
      </div>
      <label className="input">
        <span>Size</span>
        <input inputMode="decimal" value={notional} onChange={(e) => setNotional(e.target.value)} aria-describedby="size-units" />
        <span>USDC</span>
      </label>
      <div className="quick" role="group" aria-label="Size as a share of the amount available to trade">
        {[25, 50, 75, 100].map((q) => (
          <button key={q} aria-pressed={share === q} disabled={!p || maxNotional <= 0} onClick={() => setNotional(String(Math.floor((maxNotional * q) / 100)))}>{q === 100 ? "Max" : `${q}%`}</button>
        ))}
      </div>
      {connected ? (
        <button className={`btn wide ${side}`} disabled={blocker !== null || busy !== null} aria-busy={busy === "trade"} onClick={() => onOpen(side, Number(qty.toFixed(4)))}>
          {busy === "trade" ? "Waiting for signature…" : blocker ?? `${side === "long" ? "Open long" : "Open short"} · ${fmtUsd(n)} USDC`}
        </button>
      ) : (
        <button className="btn wide primary" onClick={onConnect}>Connect wallet</button>
      )}
      <div className="kvs">
        <div className="kv"><span id="size-units">Units at mark {fmtVol(m)}</span><span>{fmt2(qty)}</span></div>
        <div className="kv"><span title="The index level where the position would be closed by the engine">Liquidation index</span><span>{liq ? `≈ ${fmtVol(liq)}` : "–"}</span></div>
        <div className="kv"><span>Margin required</span><span>{fmtUsd(n * im)} USDC</span></div>
        <div className="kv"><span>Fee</span><span>{fmtUsd(n * fee)} USDC</span></div>
        <div className="kv"><span title="Paid by the side that most traders are on, to the maker desk">Funding</span><span>{fundingText}</span></div>
      </div>
      <div className="payoff">
        <label htmlFor="payoff">
          <span>If {ticker} goes to</span>
          <b>{fmtVol(target)}</b>
          <span className="muted">({movePct >= 0 ? "+" : "−"}{Math.abs(movePct)}%)</span>
        </label>
        <input id="payoff" type="range" min={-60} max={100} step={5} value={movePct} disabled={!market} onChange={(e) => setMovePct(Number(e.target.value))} />
        <p aria-live="polite" className={liquidated ? "down" : payoff >= 0 ? "up" : "down"}>
          {qty <= 0 ? "Enter a size to see the payoff." : liquidated ? `Liquidated first, at about ${fmtVol(liq!)}.` : `This order: ${fmtSigned(payoff)} USDC, before funding.`}
        </p>
      </div>
    </section>
  );
}
