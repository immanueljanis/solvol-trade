import { useEffect, useState } from "react";
import { api, type AccountView, type Close, type Fill, type LeaderRow, type MarketView, type Position } from "./api";
import { explorer, fmt2, fmtSigned, fmtUsd, fmtVol } from "./format";
import { Hedge } from "./Hedge";
import { MARKETS } from "./markets";
import { HourlyMoves, OraclePushes } from "./Moves";

type Props = {
  connected: boolean;
  owner: string | null;
  fills: Fill[];
  account: AccountView | null;
  market: MarketView | null;
  closes: Close[];
  now: number;
  busy: string | null;
  onClose: (p: Position, part: "half" | "all") => void;
  onUseHedge: (notional: number) => void;
};

/** Hover text when the desk's fills do not match the size on chain, so the entry is unknown. */
const UNKNOWN_ENTRY = "The desk's record of this position is not complete, so its entry is unknown. PnL shows only the part the engine has not settled into your collateral yet.";
type Tab = "positions" | "trades" | "leaders" | "hourly" | "oracle" | "hedge" | "method";
const TABS: [Tab, string][] = [["positions", "Positions"], ["trades", "Trades"], ["leaders", "Leaderboard"], ["hourly", "Hourly moves"], ["oracle", "Oracle"], ["hedge", "LP hedge"], ["method", "How the index works"]];
const timeFmt = new Intl.DateTimeFormat([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const label = (m: Position["market"]) => MARKETS[m].ticker;

/** Every desk trade on this market, newest first, with the viewer's own trades marked. */
function Trades({ fills, owner }: { fills: Fill[]; owner: string | null }) {
  if (!fills.length) return <p className="empty">No trades on this market yet. Yours will show here and on the chart.</p>;
  return (
    <table className="table">
      <thead>
        <tr><th>Time</th><th>Trader</th><th>Trade</th><th className="r">Size</th><th className="r">At index</th><th className="r">Transaction</th></tr>
      </thead>
      <tbody>
        {[...fills].reverse().map((f) => (
          <tr key={f.signature} className={f.owner === owner ? "mine" : undefined}>
            <td>{timeFmt.format(f.t * 1000)}</td>
            <td>{f.owner === owner ? "You" : short(f.owner)}</td>
            <td className={f.side === "long" ? "up" : "down"}>{f.close ? "Close" : "Open"} {f.side}</td>
            <td className="r">{fmt2(f.qty)} units</td>
            <td className="r">{fmtVol(f.price)}</td>
            <td className="r"><a href={explorer(f.signature)} target="_blank" rel="noreferrer">{short(f.signature)}</a></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The wallets ranked by PnL across all markets (equity plus withdrawals minus deposits), refreshed every 15 seconds. */
function Leaderboard({ owner }: { owner: string | null }) {
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const load = () =>
      api<LeaderRow[]>("/api/leaderboard")
        .then((r) => (setRows(r), setFailed(false)))
        .catch(() => setFailed(true));
    void load();
    const id = setInterval(load, 15_000);
    return () => clearInterval(id);
  }, []);
  if (!rows) return <p className="empty">{failed ? "The leaderboard is not available now. It tries again every 15 seconds." : "Loading the leaderboard…"}</p>;
  if (!rows.length) return <p className="empty">No traders yet. Deposit and open a position to be first.</p>;
  return (
    <table className="table">
      <thead>
        <tr><th className="r">Rank</th><th>Trader</th><th className="r">PnL</th><th className="r">Return</th><th className="r">Equity</th><th>Open now</th></tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.owner} className={r.owner === owner ? "mine" : undefined}>
            <td className="r">{i + 1}</td>
            <td>{r.owner === owner ? "You" : short(r.owner)}</td>
            <td className={`r ${r.pnl >= 0 ? "up" : "down"}`}>{fmtSigned(r.pnl)} USDC</td>
            <td className={`r ${r.roi >= 0 ? "up" : "down"}`}>{r.roi >= 0 ? "+" : "−"}{fmt2(Math.abs(r.roi) * 100)}%</td>
            <td className="r">{fmtUsd(r.equity)} USDC</td>
            <td>{r.positions.length ? r.positions.map((p) => `${p.side === "long" ? "Long" : "Short"} ${label(p.market)} ${fmt2(Math.abs(p.qty))}`).join(", ") : "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The bottom panel: open positions with close buttons, the trades feed, the leaderboard, the hourly moves, the oracle
 * pushes, the LP hedge calculator and the index method.
 */
export function Bottom({ connected, owner, fills, account, market, closes, now, busy, onClose, onUseHedge }: Props) {
  const [tab, setTab] = useState<Tab>("positions");
  const positions = account?.portfolio?.positions ?? [];
  const live = market?.index || 60;
  const { ticker, asset } = MARKETS[market?.name ?? "live"];

  return (
    <section className="pane bottom" aria-label="Positions and tools">
      <div className="pane-h tabs" role="tablist" aria-label="Positions and tools">
        {TABS.map(([t, name]) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {name}{t === "positions" && positions.length ? ` (${positions.length})` : ""}
          </button>
        ))}
      </div>
      <div className="scroll" role="tabpanel">
        {tab === "positions" &&
          (positions.length ? (
            <table className="table">
              <thead>
                <tr>
                  <th>Market</th><th>Side</th><th className="r">Size</th><th className="r">Value</th><th className="r">Entry</th><th className="r">Mark</th><th className="r">PnL</th><th className="r">Close</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={p.market}>
                    <td>{label(p.market)}</td>
                    <td className={p.side === "long" ? "up" : "down"}>{p.side === "long" ? "Long VOL" : "Short VOL"}</td>
                    <td className="r">{fmt2(Math.abs(p.qty))} units</td>
                    <td className="r">{fmtUsd(Math.abs(p.qty) * p.mark)} USDC</td>
                    <td className="r" title={p.entry === null ? UNKNOWN_ENTRY : undefined}>{p.entry === null ? "–" : fmtVol(p.entry)}</td>
                    <td className="r">{fmtVol(p.mark)}</td>
                    <td className={`r ${p.unrealized >= 0 ? "up" : "down"}`} title={p.entry === null ? UNKNOWN_ENTRY : undefined}>{fmtSigned(p.unrealized)} {p.unrealized >= 0 ? "gain" : "loss"}</td>
                    <td>
                      <div className="acts">
                        <button className="btn ghost" disabled={busy !== null} aria-busy={busy === `close:${p.market}:half`} onClick={() => onClose(p, "half")}>{busy === `close:${p.market}:half` ? "Signing…" : "Close half"}</button>
                        <button className="btn ghost" disabled={busy !== null} aria-busy={busy === `close:${p.market}:all`} onClick={() => onClose(p, "all")}>{busy === `close:${p.market}:all` ? "Signing…" : "Close all"}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="empty">{connected ? "No open positions yet." : "Connect a wallet to see your positions."}</p>
          ))}
        {tab === "trades" && <Trades fills={fills} owner={owner} />}
        {tab === "leaders" && <Leaderboard owner={owner} />}
        {tab === "hourly" && <HourlyMoves closes={closes} now={now} />}
        {tab === "oracle" && <OraclePushes history={market?.history ?? []} />}
        {tab === "hedge" && (
          <div className="body">
            <Hedge index={live} mark={market?.mark || live} imBps={market?.params.imBps ?? 3500} onUse={onUseHedge} />
          </div>
        )}
        {tab === "method" && (
          <div className="body prose">
            <p>{ticker} measures how much {asset} has moved, as a yearly volatility in points. 60 means {asset} moves like an asset with 60% yearly volatility. The index rises when {asset} makes big hourly moves in either direction, and falls when {asset} is quiet.</p>
            <div className="formula">
              v ← λ·v + (1 − λ)·r², r = ln(close / previous close), λ = 2^(−1/24)<br />
              {ticker} = 100 × √(8760 × v)
            </div>
            <p>Prices come from the Pyth {asset}/USD feed on Solana. Between hourly closes the index moves with the live price, with no jump at the hour. The perp runs on Toly's percolator-lean engine. A maker desk takes the other side of each trade, and funding pays it to hold the side most traders are on. Check the hourly closes yourself: <a href={`/api/closes?m=${market?.name ?? "live"}`}>/api/closes</a>.</p>
          </div>
        )}
      </div>
    </section>
  );
}
