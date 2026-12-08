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
