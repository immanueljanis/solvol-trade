import { settledPath } from "../../src/vol-index";
import type { Close } from "./api";

export type IndexPoint = { t: number; value: number };
export type MovePoint = { t: number; value: number; signed: number; live: boolean };

/**
 * The two series of the index chart, one point per hour on the same times. `index` is the settled SOL-VOL after each
 * hourly close, then the live value at `now`. `moves` is the absolute SOL move of each hour in percent (the bar
 * height), with the signed move kept for the legend, then the live move of the current hour. Closes after `now` are
 * ignored, so a replay never shows its future. Fewer than 26 past closes give empty series.
 */
export function chartData(closes: Close[], now: number, live: number, price?: number): { index: IndexPoint[]; moves: MovePoint[] } {
  const past = closes.filter((c) => c.t <= now);
  if (past.length < 26) return { index: [], moves: [] };
  const byT = new Map(past.map((c, i) => [c.t, i]));
  const index: IndexPoint[] = [];
  const moves: MovePoint[] = [];
  for (const p of settledPath(past)) {
    const i = byT.get(p.t)!;
    const signed = (past[i].c / past[i - 1].c - 1) * 100;
    index.push({ t: p.t, value: p.index });
    moves.push({ t: p.t, value: Math.abs(signed), signed, live: false });
  }
  const t = Math.floor(now);
  const last = past[past.length - 1];
  if (t > last.t) {
    index.push({ t, value: live });
    const signed = price ? (price / last.c - 1) * 100 : 0;
    moves.push({ t, value: Math.abs(signed), signed, live: true });
  }
  return { index, moves };
}

/** The settled index at the last hourly close at least 24 hours before `now`, or null when the closes are too few. */
export function dayAgoIndex(closes: Close[], now: number): number | null {
  if (closes.length < 50) return null;
  const p = settledPath(closes.filter((c) => c.t <= now - 86400));
  return p.length ? p[p.length - 1].index : null;
}
