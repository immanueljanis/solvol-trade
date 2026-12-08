/** Hourly EWMA decay for a 24-hour half-life. */
export const LAMBDA = 2 ** (-1 / 24);
export const HOURS_PER_YEAR = 8760;
const HOUR_S = 3600;
const SEED_HOURS = 24;

/** One hourly close: t is the unix second at the end of the hour, c the Pyth close price. */
export type Close = { t: number; c: number };

/** Vol points (annualized volatility × 100) from an hourly variance. */
export const toIndex = (v: number): number => 100 * Math.sqrt(Math.max(v, 0) * HOURS_PER_YEAR);

/** The on-chain mark: vol points with 6 decimals. */
export const encodeE6 = (index: number): bigint => BigInt(Math.round(index * 1e6));

/**
 * One EWMA step over dt hours: v' = λ^dt·v + (1 − λ^dt)·r²/dt, with r = ln(price / from).
 * The same rule covers a full hour (dt = 1), a gap of k hours (dt = k) and the live part of an hour (0 < dt < 1).
 */
export function liveVariance(v: number, from: number, price: number, dt: number): number {
  const decay = LAMBDA ** dt;
  const r = Math.log(price / from);
  return decay * v + ((1 - decay) * r * r) / dt;
}

/**
 * The settled index after each close, in time order. The first variance is the mean squared return of the first
 * 24 returns; every later return is one EWMA step over the hours since the previous close. Points start at close 25.
 */
export function settledPath(closes: Close[]): { t: number; index: number; v: number }[] {
  if (closes.length < SEED_HOURS + 2) throw new Error(`settle: need at least ${SEED_HOURS + 2} closes, got ${closes.length}`);
  let sum = 0;
  for (let i = 1; i <= SEED_HOURS; i++) sum += Math.log(closes[i].c / closes[i - 1].c) ** 2;
  let v = sum / SEED_HOURS;
  const out: { t: number; index: number; v: number }[] = [];
  for (let i = SEED_HOURS + 1; i < closes.length; i++) {
    const dt = Math.max(1, Math.round((closes[i].t - closes[i - 1].t) / HOUR_S));
    v = liveVariance(v, closes[i - 1].c, closes[i].c, dt);
    out.push({ t: closes[i].t, index: toIndex(v), v });
  }
  return out;
}

/** The settled hourly variance after a run of closes in time order (the last point of settledPath). */
export function settle(closes: Close[]): number {
  const p = settledPath(closes);
  return p[p.length - 1].v;
}
