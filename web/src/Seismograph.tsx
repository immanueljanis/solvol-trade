import { useMemo } from "react";
import { settledPath } from "../../src/vol-index";
import type { Close, HistoryPoint } from "./api";
import { fmtVol } from "./format";

const W = 1000;
const TRACE_TOP = 16;
const TRACE_BOTTOM = 246;
const STRIP_BOTTOM = 332;
const STRIP_HEIGHT = 58;

type Props = { closes: Close[]; history: HistoryPoint[]; live: number; price?: number; range: "24h" | "7d"; now: number };

/**
 * The SOL-VOL trace drawn like a seismograph drum: the red line is the index (hourly settled values, the keeper's
 * pushes and the live value at the right edge); the bars below are the absolute hourly return of SOL, the tremor
 * that moves the index. The current hour's bar is live and red.
 */
export function Seismograph({ closes, history, live, price, range, now }: Props) {
  const span = range === "24h" ? 86400 : 7 * 86400;
  const t0 = now - span;
  const settled = useMemo(() => (closes.length > 26 ? settledPath(closes) : []), [closes]);

  const points = useMemo(() => {
    const fromHistory = range === "24h" ? history.filter((h) => h.t >= t0).map((h) => ({ t: h.t, index: h.index })) : [];
    const fromSettled = settled.filter((p) => p.t >= t0 - 3600).map((p) => ({ t: p.t, index: p.index }));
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
    for (let i = 1; i < closes.length; i++) if (closes[i].t > t0) out.push({ t: closes[i].t, r: Math.abs(Math.log(closes[i].c / closes[i - 1].c)), live: false });
    const last = closes[closes.length - 1];
    if (last && price) out.push({ t: now, r: Math.abs(Math.log(price / last.c)), live: true });
    return out;
  }, [closes, t0, now, price]);
  const rMax = Math.max(0.004, ...bars.map((b) => b.r));
  const barW = (3600 / span) * W * 0.55;

  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(2)},${y(p.index).toFixed(2)}`).join("");
  const ticks: number[] = [];
  const tickStep = range === "24h" ? 6 * 3600 : 86400;
  for (let t = Math.ceil(t0 / tickStep) * tickStep; t < now; t += tickStep) ticks.push(t);
  const label = (t: number) =>
    range === "24h"
      ? new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : new Date(t * 1000).toLocaleDateString([], { weekday: "short", day: "numeric" });
  const pct = (v: number) => `${(v / 340) * 100}%`;

  return (
    <figure className="drum" style={{ margin: 0 }} aria-label={`SOL-VOL over the last ${range}, now ${fmtVol(live)}`}>
      <svg viewBox={`0 0 ${W} 340`} preserveAspectRatio="none" role="img" aria-hidden="true">
        {grid.map((g) => (
          <line key={g} x1={0} x2={W} y1={y(g)} y2={y(g)} stroke="var(--line-soft)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {ticks.map((t) => (
          <line key={t} x1={x(t)} x2={x(t)} y1={TRACE_TOP} y2={STRIP_BOTTOM} stroke="var(--line-soft)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {bars.map((b) => {
          const h = Math.max(1, (b.r / rMax) * STRIP_HEIGHT);
          return <rect key={`${b.t}-${b.live}`} x={x(b.t) - barW} y={STRIP_BOTTOM - h} width={barW} height={h} fill={b.live ? "var(--red)" : "var(--muted)"} opacity={b.live ? 1 : 0.55} />;
        })}
        <path d={d} fill="none" stroke="var(--red)" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {grid.map((g) => (
        <span key={g} className="grid-label" style={{ top: pct(y(g)) }}>{g}</span>
      ))}
      {ticks.map((t) => (
        <span key={t} className="time-label" style={{ left: `${(x(t) / W) * 100}%` }}>{label(t)}</span>
      ))}
      <span className="needle-label" style={{ top: pct(y(live)), left: "100%" }}>
        <svg width="8" height="8" viewBox="0 0 8 8" style={{ position: "absolute", right: -4, top: "50%", marginTop: -4, overflow: "visible" }} aria-hidden="true">
          <circle cx="4" cy="4" r="4" fill="var(--red)" className="pulse" />
          <circle cx="4" cy="4" r="4" fill="var(--red)" />
        </svg>
        {fmtVol(live)}
      </span>
    </figure>
  );
}
