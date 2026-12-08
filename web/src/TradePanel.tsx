import type { AccountView, MarketView } from "./api";
import { fmt2, fmtSigned, fmtUsd, fmtVol } from "./format";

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
  onClose: (side: Side, qty: number) => void;
};

/** The single-position liquidation index for collateral c, quantity q at mark m and maintenance rate mm, or null. */
function liquidationIndex(side: Side, c: number, q: number, m: number, mm: number): number | null {
  if (q <= 0) return null;
  const l = side === "long" ? (q * m - c) / (q * (1 - mm)) : (c + q * m) / (q * (1 + mm));
  return l > 0 ? l : null;
}

/** Open long or short VOL against the maker desk, with the margin, fee, funding and liquidation shown before signing. */
export function TradePanel({ market, account, connected, busy, side, notional, setSide, setNotional, onOpen, onClose }: Props) {
  const m = market?.mark ?? 0;
  const im = (market?.params.imBps ?? 3500) / 1e4;
  const mm = (market?.params.mmBps ?? 3000) / 1e4;
  const fee = (market?.params.tradeFeeBps ?? 10) / 1e4;
  const p = account?.portfolio ?? null;
  const pos = p?.positions.find((x) => x.market === market?.name) ?? null;
  const n = Number(notional) || 0;
  const qty = m > 0 ? n / m : 0;
  const maxNotional = p ? Math.max(0, Math.floor(p.free / (im + fee))) : 0;
  const liq = p ? liquidationIndex(side, p.equity - n * fee, qty + (pos && pos.side === side ? Math.abs(pos.qty) : 0), m, mm) : null;
  const opposite = pos && pos.side !== side;
  const stale = market ? market.oracleAgeSlots > 150 : false;

  let blocker: string | null = null;
  if (!connected) blocker = "Connect a wallet to trade";
  else if (!p) blocker = "Deposit collateral first";
  else if (opposite) blocker = `Close your ${pos!.side} first`;
  else if (n <= 0) blocker = "Enter a size";
  else if (n > maxNotional) blocker = `Max ${fmtUsd(maxNotional)} USDC with your collateral`;
  else if (stale) blocker = "Index update delayed, try again soon";

  const funding = market?.funding;
  const fundingText = !funding || funding.payer === "none" ? "No funding right now" : `${funding.payer === "longs" ? "Longs" : "Shorts"} pay ${fmt2(funding.bpsPer8h / 100)}% per 8 h`;

  return (
    <section className="panel" aria-labelledby="trade-h">
      <h2 id="trade-h">Trade SOL volatility</h2>
      <div className="sides" role="group" aria-label="Side">
        <button className="side long" aria-pressed={side === "long"} onClick={() => setSide("long")}>
          <strong>Bet on shaking</strong>
          <small>Long VOL · wins if SOL moves more</small>
        </button>
        <button className="side short" aria-pressed={side === "short"} onClick={() => setSide("short")}>
          <strong>Bet on calm</strong>
          <small>Short VOL · wins if SOL goes quiet</small>
        </button>
      </div>
      <div className="field">
        <label htmlFor="size">Size</label>
        <div className="input">
          <input id="size" inputMode="decimal" value={notional} onChange={(e) => setNotional(e.target.value)} aria-describedby="size-units" />
          <span>USDC</span>
        </div>
        <div className="presets">
          {[100, 500, 1000].map((v) => <button key={v} onClick={() => setNotional(String(v))}>{v}</button>)}
          <button onClick={() => setNotional(String(maxNotional))} disabled={!p}>Max</button>
        </div>
      </div>
      <div className="row"><span id="size-units">Units at {fmtVol(m)}</span><span className="num">{fmt2(qty)}</span></div>
      <div className="row"><span>Margin needed</span><span className="num">{fmtUsd(n * im)} USDC</span></div>
      <div className="row"><span>Fee</span><span className="num">{fmtUsd(n * fee)} USDC</span></div>
      <div className="row"><span>Liquidation if index {side === "long" ? "falls to" : "rises to"}</span><span className="num">{liq ? `≈ ${fmtVol(liq)}` : "–"}</span></div>
      <div className="row"><span>Funding</span><span>{fundingText}</span></div>
      <button
        className={`btn ${side}`}
        style={{ marginTop: 12 }}
        disabled={blocker !== null || busy !== null}
        aria-busy={busy === "trade"}
        onClick={() => onOpen(side, Number(qty.toFixed(4)))}
      >
        {busy === "trade" ? "Waiting for signature…" : blocker ?? `${side === "long" ? "Open long" : "Open short"} VOL · ${fmtUsd(n)} USDC`}
      </button>

      <div className="position" style={{ marginTop: 18, borderTop: "1px solid var(--line-soft)", paddingTop: 14 }}>
        {pos ? (
          <>
            <div className="head">
              <strong className={pos.side === "long" ? "red" : "calm"}>{pos.side === "long" ? "Long VOL" : "Short VOL"}</strong>
              <span className="num muted">{fmt2(Math.abs(pos.qty))} units</span>
            </div>
            <div className="row"><span>Break-even index</span><span className="num">{fmtVol(pos.breakEven)}</span></div>
            <div className="row"><span>Mark</span><span className="num">{fmtVol(pos.mark)}</span></div>
            <div className="row">
              <span>Open PnL</span>
              <span className={`num ${pos.unrealized >= 0 ? "calm" : "red"}`}>{fmtSigned(pos.unrealized)} {pos.unrealized >= 0 ? "gain" : "loss"}</span>
            </div>
            <div className="btns" style={{ marginTop: 10 }}>
              <button className="btn ghost" disabled={busy !== null} onClick={() => onClose(pos.side, Number((Math.abs(pos.qty) / 2).toFixed(4)))}>Close half</button>
              <button className="btn ghost" disabled={busy !== null} aria-busy={busy === "close"} onClick={() => onClose(pos.side, Math.abs(pos.qty))}>
                {busy === "close" ? "Signing…" : "Close all"}
              </button>
            </div>
          </>
        ) : (
          <p className="empty">No open position. Your position, its break-even index and its PnL show here.</p>
        )}
      </div>
    </section>
  );
}
