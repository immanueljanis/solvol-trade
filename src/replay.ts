import type { Tick } from "./keeper.js";
import type { Close } from "./vol-index.js";

/** Past seconds per real second in a replay: one past hour every 10 s. */
export const REPLAY_SPEED = 360;

/** The start position i and the size of the largest fall from closes[i] to closes[i + hours], as a fraction. */
export function largestDrop(closes: Close[], hours = 24): { i: number; drop: number } {
  let best = { i: 0, drop: 0 };
  for (let i = 0; i + hours < closes.length; i++) {
    const drop = 1 - closes[i + hours].c / closes[i].c;
    if (drop > best.drop) best = { i, drop };
  }
  return best;
}

/** The price at past time t: linear between the hourly closes, the first or last close outside them. */
export function priceAt(closes: Close[], t: number): number {
  if (t <= closes[0].t) return closes[0].c;
  for (let i = 1; i < closes.length; i++) {
    if (t <= closes[i].t) {
      const a = closes[i - 1];
      const b = closes[i];
      return a.c + ((b.c - a.c) * (t - a.t)) / (b.t - a.t);
    }
  }
  return closes[closes.length - 1].c;
}

/**
 * The replay tick source: walks the closes from the first to the last at `speed` past seconds per real second, then
 * starts again at the first close. The keeper sees past time go back and resets the market to its bootstrap closes.
 */
export function replayTicks(closes: Close[], speed = REPLAY_SPEED, clock = () => Date.now() / 1000): () => Promise<Tick> {
  const span = closes[closes.length - 1].t - closes[0].t;
  let start = clock();
  return async () => {
    if ((clock() - start) * speed > span) start = clock();
    const t = closes[0].t + (clock() - start) * speed;
    return { price: priceAt(closes, t), nowS: t };
  };
}
