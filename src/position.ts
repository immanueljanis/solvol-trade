import { kScaleOf, type LeanAbi } from "../vendor/percolator/abi.js";
import { ADL_ONE, POS_SCALE, SIDE } from "../vendor/percolator/constants.js";

type SideState = { adlLong: bigint; adlShort: bigint; kLong: bigint; kShort: bigint; abi: LeanAbi };
type LegState = { side: number; rawBasis: bigint };

/** The effective (after ADL) quantity of a leg in 10^-6 units: positive long, negative short (program legEffectiveQty). */
export function signedQty(m: SideState, l: LegState): bigint {
  if (l.side === SIDE.FLAT || l.rawBasis === 0n) return 0n;
  const q = (l.rawBasis * (l.side === SIDE.LONG ? m.adlLong : m.adlShort)) / ADL_ONE;
  return l.side === SIDE.LONG ? q : -q;
}

/** The unsettled PnL of a leg in quote atoms at the market's current K (program settleAndRefreshLeg). */
export function unsettledPnl(m: SideState, l: LegState & { entryK: bigint }): bigint {
  if (l.side === SIDE.FLAT || l.rawBasis === 0n) return 0n;
  const k = l.side === SIDE.LONG ? m.kLong : m.kShort;
  const d = POS_SCALE * kScaleOf(m.abi);
  if (k >= l.entryK) return (l.rawBasis * (k - l.entryK)) / d;
  return -((l.rawBasis * (l.entryK - k) + d - 1n) / d);
}

/** Sizes under this many units count as flat, so float sums of fill sizes do not leave dust. */
const DUST = 1e-6;
/** A fill-based size within this many units of the chain's size is the same size. */
const SAME_QTY = 0.001;

/** One relayed trade at unix second `t`. `before` is the owner's signed size on chain just before it; older fills lack it. */
export type FillLike = { t: number; side: "long" | "short"; close: boolean; qty: number; price: number; before?: number };
/** How long a chain read can lag the newest fill, in seconds: two account polls. */
const LAG_S = 10;
/** The longest gap between two fills in which the second one's `before` can be stale: the signing time plus RPC lag. */
const STALE_S = 60;

/**
 * The signed size and the average entry index of one owner's position on one market, from the owner's fills in time
 * order. A close fill carries the side of the position it closes. Fills on the same side as the position average in by
 * size; fills on the other side reduce it at the same entry, and the part past flat starts a new entry at its price.
 * When a fill's `before` differs from the size so far, a fill is missing from the record: the size takes `before`, and
 * the entry is unknown (null) until the position is flat or flips. A `before` equal to the size before the previous
 * fill, within STALE_S seconds of it, is a chain read one trade stale, not a missing fill, so it changes nothing. The
 * engine settles PnL into collateral whenever a portfolio changes, so its own break-even moves to the mark; this entry
 * stays where the trader got in.
 */
export function averageEntry(fills: FillLike[]): { qty: number; entry: number | null } {
  let qty = 0;
  let prev = 0;
  let prevT = -Infinity;
  let entry: number | null = 0;
  for (const f of fills) {
    const b = f.before;
    const stale = b !== undefined && Math.abs(b - prev) <= SAME_QTY && f.t - prevT <= STALE_S;
    if (b !== undefined && Math.abs(b - qty) > SAME_QTY && !stale) [qty, entry] = [b, null];
    [prev, prevT] = [qty, f.t];
    const d = (f.side === "long") !== f.close ? f.qty : -f.qty;
    if (Math.abs(qty) < DUST) entry = f.price;
    else if (Math.sign(d) === Math.sign(qty)) entry = entry === null ? null : (entry * Math.abs(qty) + f.price * Math.abs(d)) / (Math.abs(qty) + Math.abs(d));
    else if (Math.abs(d) > Math.abs(qty) + DUST) entry = f.price;
    qty += d;
    if (Math.abs(qty) < DUST) [qty, entry] = [0, 0];
  }
  return { qty, entry };
}

/**
 * The entry index of an open position from the owner's fills on its market, or null when no entry is known. The fills
 * match when they add up to the chain's size. For LAG_S seconds after the newest fill, the fills without it also match,
 * because the chain read of a poll can lag the record by one trade. Null tells the caller to keep the chain's PnL and
 * show no entry.
 */
export function fillEntry(chainQty: number, fills: FillLike[], now: number): number | null {
  const lagging = (fills.at(-1)?.t ?? -Infinity) >= now - LAG_S;
  for (const own of lagging ? [averageEntry(fills), averageEntry(fills.slice(0, -1))] : [averageEntry(fills)]) {
    if (own.qty !== 0 && Math.abs(own.qty - chainQty) <= SAME_QTY) return own.entry;
  }
  return null;
}

/** Funding for one oracle update: the side the maker is against pays cap × min(1, |net| / limit). Sign 0 = longs pay. */
export function makerFunding(makerNet: bigint, limit: bigint, cap: bigint): { sign: 0 | 1; e6: bigint } {
  if (makerNet === 0n || cap <= 0n) return { sign: 0, e6: 0n };
  const abs = makerNet < 0n ? -makerNet : makerNet;
  return { sign: makerNet < 0n ? 0 : 1, e6: (cap * (abs < limit ? abs : limit)) / limit };
}

/**
 * The totals of a portfolio in quote atoms. The engine moves the maintenance margin of each open leg out of `capital`
 * into `totalLockedMm`; that margin is still the owner's money, so collateral and equity add it back. `open` is the
 * unsettled PnL of the open legs. Free collateral is what is left after the initial margin, never below 0.
 */
export function portfolioTotals(p: { capital: bigint; totalLockedMm: bigint; totalIm: bigint }, open: bigint): { collateral: bigint; equity: bigint; free: bigint } {
  const collateral = p.capital + p.totalLockedMm;
  return { collateral, equity: collateral + open, free: collateral > p.totalIm ? collateral - p.totalIm : 0n };
}
