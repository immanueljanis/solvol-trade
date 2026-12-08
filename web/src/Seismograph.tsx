import { useMemo } from "react";
import { settledPath } from "../../src/vol-index";
import type { Close, HistoryPoint } from "./api";
import { fmtVol } from "./format";

const W = 1000;
const H = 340;
const TRACE_TOP = 8;
const TRACE_BOTTOM = 250;
const STRIP_BOTTOM = H;
const STRIP_HEIGHT = 70;

type Props = { closes: Close[]; history: HistoryPoint[]; live: number; price?: number; range: "24h" | "7d"; now: number };

/**
 * The SOL-VOL chart. The line is the index (hourly settled values, the keeper's pushes and the live value at the right
 * edge). The bars below are the absolute hourly return of SOL, the moves that drive the index; the current hour's bar
 * is live. The value axis and the live value tag sit in the right gutter, as on an exchange chart.
 */
export function Seismograph({ closes, history, live, price, range, now }: Props) {
  const span = range === "24h" ? 86400 : 7 * 86400;
  const t0 = now - span;
  const settled = useMemo(() => (closes.length > 26 ? settledPath(closes) : []), [closes]);

  const points = useMemo(() => {
    const fromHistory = range === "24h" ? history.filter((h) => h.t >= t0 && h.t <= now).map((h) => ({ t: h.t, index: h.index })) : [];
    const fromSettled = settled.filter((p) => p.t >= t0 - 3600 && p.t <= now).map((p) => ({ t: p.t, index: p.index }));
    return [...fromSettled, ...fromHistory].sort((a, b) => a.t - b.t).concat([{ t: now, index: live }]);
  }, [settled, history, range, t0, now, live]);

  const values = points.map((p) => p.index);
  const lo = Math.max(0, Math.floor((Math.min(...values) - 4) / 10) * 10);
  const hi = Math.ceil((Math.max(...values) + 4) / 10) * 10;
  const x = (t: number) => ((t - t0) / span) * W;
  const y = (v: number) => TRACE_BOTTOM - ((v - lo) / (hi - lo)) * (TRACE_BOTTOM - TRACE_TOP);
  const step = hi - lo > 80 ? 20 : 10;
  const grid: number[] = [];
  for (let g = lo; g <= hi; g += step) grid.push(g);

  const bars = useMemo(() => {
    const out: { t: number; r: number; live: boolean }[] = [];
    for (let i = 1; i < closes.length; i++) if (closes[i].t > t0 && closes[i].t <= now) out.push({ t: closes[i].t, r: Math.abs(Math.log(closes[i].c / closes[i - 1].c)), live: false });
    const last = closes.filter((c) => c.t <= now).at(-1);
    if (last && price) out.push({ t: now, r: Math.abs(Math.log(price / last.c)), live: true });
    return out;
  }, [closes, t0, now, price]);
  const rMax = Math.max(0.004, ...bars.map((b) => b.r));
  const barW = (3600 / span) * W * 0.6;

  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(2)},${y(p.index).toFixed(2)}`).join("");
  const ticks: number[] = [];
  const tickStep = range === "24h" ? 4 * 3600 : 86400;
  for (let t = Math.ceil(t0 / tickStep) * tickStep; t < now - tickStep / 4; t += tickStep) ticks.push(t);
  const label = (t: number) =>
    range === "24h"
      ? new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
      : new Date(t * 1000).toLocaleDateString([], { month: "short", day: "numeric" });
  const pct = (v: number) => `${(v / H) * 100}%`;

  return (
    <figure className="drum" aria-label={`SOL-VOL over the last ${range}, now ${fmtVol(live)}`}>
      <div className="plot">
        <svg className="trace" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {grid.map((g) => (
            <line key={g} x1={0} x2={W} y1={y(g)} y2={y(g)} stroke="var(--line-soft)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {ticks.map((t) => (
            <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={STRIP_BOTTOM} stroke="var(--line-soft)" strokeWidth={1} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
          ))}
          {bars.map((b) => {
            const h = Math.max(1, (b.r / rMax) * STRIP_HEIGHT);
            return <rect key={`${b.t}-${b.live}`} x={x(b.t) - barW} y={STRIP_BOTTOM - h} width={barW} height={h} fill={b.live ? "var(--long)" : "var(--muted)"} opacity={b.live ? 0.9 : 0.35} />;
          })}
          <line x1={0} x2={W} y1={y(live)} y2={y(live)} stroke="var(--long)" strokeWidth={1} strokeDasharray="3 3" opacity={0.6} vectorEffect="non-scaling-stroke" />
          <path d={d} fill="none" stroke="var(--long)" strokeWidth={1.75} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {grid.filter((g) => Math.abs(y(g) - y(live)) > 14).map((g) => (
          <span key={g} className="y-label" style={{ top: pct(y(g)) }}>{g}</span>
        ))}
        {ticks.map((t) => (
          <span key={t} className="x-label" style={{ left: `${(x(t) / W) * 100}%` }}>{label(t)}</span>
        ))}
        <span className="tag" style={{ top: pct(y(live)) }}>{fmtVol(live)}</span>
        <svg className="needle" width="8" height="8" viewBox="0 0 8 8" style={{ top: pct(y(live)) }} aria-hidden="true">
          <circle cx="4" cy="4" r="4" fill="var(--long)" className="pulse" />
          <circle cx="4" cy="4" r="3" fill="var(--long)" />
        </svg>
      </div>
    </figure>
  );
}
