import { useMemo, useState } from "react";
import { settledPath } from "../../src/vol-index";
import type { Close, HistoryPoint } from "./api";
import { fmt2, fmtVol } from "./format";

const hourFmt = new Intl.DateTimeFormat([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const secFmt = new Intl.DateTimeFormat([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

/** The tape: every hourly close with its SOL move and the settled index, and the keeper's recent oracle pushes. */
export function Tape({ closes, history }: { closes: Close[]; history: HistoryPoint[] }) {
  const [tab, setTab] = useState<"hourly" | "oracle">("hourly");
  const hourly = useMemo(() => {
    if (closes.length < 27) return [];
    const index = new Map(settledPath(closes).map((p) => [p.t, p.index]));
    const out: { t: number; c: number; move: number; index?: number }[] = [];
    for (let i = closes.length - 1; i > 0 && out.length < 96; i--) {
      out.push({ t: closes[i].t, c: closes[i].c, move: closes[i].c / closes[i - 1].c - 1, index: index.get(closes[i].t) });
    }
    return out;
  }, [closes]);
  const pushes = history.slice(-120).reverse();

  return (
    <section className="pane tape" aria-label="Tape">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "hourly"} onClick={() => setTab("hourly")}>Hourly moves</button>
        <button role="tab" aria-selected={tab === "oracle"} onClick={() => setTab("oracle")}>Oracle</button>
      </div>
      <div className="scroll" role="tabpanel">
        {tab === "hourly" ? (
          <table className="table">
            <thead><tr><th>Hour end</th><th className="r">SOL</th><th className="r">Move</th><th className="r">Index</th></tr></thead>
            <tbody>
              {hourly.map((h) => (
                <tr key={h.t}>
                  <td className="muted">{hourFmt.format(h.t * 1000)}</td>
                  <td className="r">{fmt2(h.c)}</td>
                  <td className={`r ${h.move >= 0 ? "up" : "down"}`}>{h.move >= 0 ? "+" : "−"}{fmt2(Math.abs(h.move) * 100)}%</td>
                  <td className="r">{h.index === undefined ? "–" : fmtVol(h.index)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : pushes.length ? (
          <table className="table">
            <thead><tr><th>Time</th><th className="r">Index</th><th className="r">Mark</th></tr></thead>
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
        ) : (
          <p className="empty">No oracle pushes yet. The keeper pushes the index to the market every few seconds.</p>
        )}
      </div>
    </section>
  );
}
