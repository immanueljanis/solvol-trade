import { useState } from "react";
import type { AccountView, Close, MarketView, Position } from "./api";
import { fmt2, fmtSigned, fmtUsd, fmtVol } from "./format";
import { Hedge } from "./Hedge";
import { HourlyMoves, OraclePushes } from "./Moves";

type Props = {
  connected: boolean;
  account: AccountView | null;
  market: MarketView | null;
  closes: Close[];
  now: number;
  busy: string | null;
  onClose: (p: Position, qty: number) => void;
  onUseHedge: (notional: number) => void;
};

/** The bottom panel: open positions with close buttons, the hourly moves, the oracle pushes, the LP hedge calculator and the index method. */
export function Bottom({ connected, account, market, closes, now, busy, onClose, onUseHedge }: Props) {
  const [tab, setTab] = useState<"positions" | "hourly" | "oracle" | "hedge" | "method">("positions");
  const positions = account?.portfolio?.positions ?? [];
  const live = market?.index || 60;

  return (
    <section className="pane bottom" aria-label="Positions and tools">
      <div className="pane-h tabs" role="tablist" aria-label="Positions and tools">
        <button role="tab" aria-selected={tab === "positions"} onClick={() => setTab("positions")}>Positions{positions.length ? ` (${positions.length})` : ""}</button>
        <button role="tab" aria-selected={tab === "hourly"} onClick={() => setTab("hourly")}>Hourly moves</button>
        <button role="tab" aria-selected={tab === "oracle"} onClick={() => setTab("oracle")}>Oracle</button>
        <button role="tab" aria-selected={tab === "hedge"} onClick={() => setTab("hedge")}>LP hedge</button>
        <button role="tab" aria-selected={tab === "method"} onClick={() => setTab("method")}>How the index works</button>
      </div>
      <div className="scroll" role="tabpanel">
        {tab === "positions" &&
          (positions.length ? (
            <table className="table">
              <thead>
                <tr>
                  <th>Market</th><th>Side</th><th className="r">Size</th><th className="r">Value</th><th className="r">Break-even</th><th className="r">Mark</th><th className="r">PnL</th><th className="r">Close</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={p.market}>
                    <td>SOL-VOL{p.market === "replay" ? " replay" : ""}</td>
                    <td className={p.side === "long" ? "up" : "down"}>{p.side === "long" ? "Long VOL" : "Short VOL"}</td>
                    <td className="r">{fmt2(Math.abs(p.qty))} units</td>
                    <td className="r">{fmtUsd(Math.abs(p.qty) * p.mark)} USDC</td>
                    <td className="r">{fmtVol(p.breakEven)}</td>
                    <td className="r">{fmtVol(p.mark)}</td>
                    <td className={`r ${p.unrealized >= 0 ? "up" : "down"}`}>{fmtSigned(p.unrealized)} {p.unrealized >= 0 ? "gain" : "loss"}</td>
                    <td>
                      <div className="acts">
                        <button className="btn ghost" disabled={busy !== null} onClick={() => onClose(p, Number((Math.abs(p.qty) / 2).toFixed(4)))}>Close half</button>
                        <button className="btn ghost" disabled={busy !== null} aria-busy={busy === "close"} onClick={() => onClose(p, Math.abs(p.qty))}>{busy === "close" ? "Signing…" : "Close all"}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="empty">{connected ? "No open positions yet." : "Connect a wallet to see your positions."}</p>
          ))}
        {tab === "hourly" && <HourlyMoves closes={closes} now={now} />}
        {tab === "oracle" && <OraclePushes history={market?.history ?? []} />}
        {tab === "hedge" && (
          <div className="body">
            <Hedge index={live} mark={market?.mark || live} imBps={market?.params.imBps ?? 3500} onUse={onUseHedge} />
          </div>
        )}
        {tab === "method" && (
          <div className="body prose">
            <p>SOL-VOL measures how much SOL has moved, as a yearly volatility in points. 60 means SOL moves like an asset with 60% yearly volatility. The index rises when SOL makes big hourly moves in either direction, and falls when SOL is quiet.</p>
            <div className="formula">
              v ← λ·v + (1 − λ)·r², r = ln(close / previous close), λ = 2^(−1/24)<br />
              SOL-VOL = 100 × √(8760 × v)
            </div>
            <p>Prices come from the Pyth SOL/USD feed on Solana. Between hourly closes the index moves with the live price, with no jump at the hour. The perp runs on Toly's percolator-lean engine. A maker desk takes the other side of each trade, and funding pays it to hold the side most traders are on. Check the hourly closes yourself: <a href="/api/closes?m=live">/api/closes</a>.</p>
          </div>
        )}
      </div>
    </section>
  );
}
