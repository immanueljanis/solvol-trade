import { useMemo } from "react";
import { settledPath } from "../../src/vol-index";
import type { Close, HistoryPoint } from "./api";
import { fmt2, fmtVol } from "./format";

const hourFmt = new Intl.DateTimeFormat([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const secFmt = new Intl.DateTimeFormat([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

/**
 * The last 96 hourly closes up to `now`, newest first: SOL price, the signed move with a bar for its size, and the
 * settled index after that hour. Closes after `now` (the future of a replay) are not shown.
 */
export function HourlyMoves({ closes, now }: { closes: Close[]; now: number }) {
  const rows = useMemo(() => {
    const past = closes.filter((c) => c.t <= now);
    if (past.length < 27) return [];
    const index = new Map(settledPath(past).map((p) => [p.t, p.index]));
    const out: { t: number; c: number; move: number; index?: number }[] = [];
    for (let i = past.length - 1; i > 0 && out.length < 96; i--) {
      out.push({ t: past[i].t, c: past[i].c, move: past[i].c / past[i - 1].c - 1, index: index.get(past[i].t) });
    }
    return out;
  }, [closes, now]);
  const max = Math.max(0.001, ...rows.map((r) => Math.abs(r.move)));
  if (!rows.length) return <p className="empty">Loading the hourly closes…</p>;
  return (
    <table className="table">
      <thead><tr><th>Hour end</th><th className="r">SOL</th><th className="r">Move</th><th className="meter-h"><span className="sr-only">Size of the move</span></th><th className="r">Index after</th></tr></thead>
      <tbody>
        {rows.map((h) => (
          <tr key={h.t}>
            <td className="muted">{hourFmt.format(h.t * 1000)}</td>
            <td className="r">${fmt2(h.c)}</td>
            <td className={`r ${h.move >= 0 ? "up" : "down"}`}>{h.move >= 0 ? "+" : "−"}{fmt2(Math.abs(h.move) * 100)}%</td>
            <td className="meter-cell"><span className="meter"><i style={{ width: `${(Math.abs(h.move) / max) * 100}%` }} /></span></td>
            <td className="r">{h.index === undefined ? "–" : fmtVol(h.index)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The keeper's recent oracle pushes, newest first: the index it pushed and the mark that resulted. */
export function OraclePushes({ history }: { history: HistoryPoint[] }) {
  const pushes = history.slice(-120).reverse();
  if (!pushes.length) return <p className="empty">No oracle pushes yet. The keeper pushes the index when it moves 0.05 points or more, and at least every 30 seconds.</p>;
  return (
    <table className="table">
      <thead><tr><th>Time</th><th className="r">Index pushed</th><th className="r">Mark</th></tr></thead>
      <tbody>
        {pushes.map((p) => (
          <tr key={`${p.t}-${p.slot}`}>
            <td className="muted">{secFmt.format(p.t * 1000)}</td>
            <td className="r">{fmtVol(p.index)}</td>
            <td className="r">{fmtVol(p.mark)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
