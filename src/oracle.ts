/** The largest price move the program accepts dt slots after the last update: half of maxMoveBps when dt is 1. */
export function maxStep(mark: bigint, maxMoveBps: bigint, dt: bigint): bigint {
  const bps = dt === 1n && maxMoveBps > 1n ? maxMoveBps >> 1n : maxMoveBps;
  return (mark * bps) / 10_000n;
}

/** The next oracle price toward the target. An empty market takes the target at once; else the move is clamped. */
export function nextPrice(mark: bigint, target: bigint, maxMoveBps: bigint, dt: bigint, empty: boolean): bigint {
  if (empty) return target;
  const step = maxStep(mark, maxMoveBps, dt);
  if (target > mark + step) return mark + step;
  if (target < mark - step) return mark - step;
  return target;
}
