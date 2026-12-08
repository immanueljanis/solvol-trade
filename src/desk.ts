import { MAKER_LIMIT, TRADE_MAX, TRADE_MIN } from "./limits.js";
import { MAX_PRICE_AGE_S } from "./prices.js";

/** The oldest oracle (in slots, about 60 s) at which the desk still signs. */
export const MAX_MARK_AGE_SLOTS = 150n;

export type TradeCheck = { ok: true } | { ok: false; reason: "size" | "maker limit" | "stale index"; max?: bigint };

/**
 * The maker desk's checks for one user trade. qty is the user's signed change (positive = buy VOL); the maker takes
 * the opposite. A trade that makes the maker's absolute net position larger than MAKER_LIMIT is refused with the
 * largest size it accepts in that direction; a trade that makes it smaller always passes this check.
 */
export function checkTrade(a: { qty: bigint; makerNet: bigint; markAgeSlots: bigint; feedAgeS: number; mark: bigint; target: bigint; maxMoveBps: bigint }): TradeCheck {
  const size = a.qty < 0n ? -a.qty : a.qty;
  if (size < TRADE_MIN || size > TRADE_MAX) return { ok: false, reason: "size", max: TRADE_MAX };
  const gap = a.mark > a.target ? a.mark - a.target : a.target - a.mark;
  if (a.markAgeSlots > MAX_MARK_AGE_SLOTS || a.feedAgeS > MAX_PRICE_AGE_S || gap * 10_000n > a.mark * a.maxMoveBps) return { ok: false, reason: "stale index" };
  const before = a.makerNet < 0n ? -a.makerNet : a.makerNet;
  const afterNet = a.makerNet - a.qty;
  const after = afterNet < 0n ? -afterNet : afterNet;
  if (after > MAKER_LIMIT && after > before) {
    const room = a.qty > 0n ? a.makerNet + MAKER_LIMIT : MAKER_LIMIT - a.makerNet;
    return { ok: false, reason: "maker limit", max: room > 0n ? room : 0n };
  }
  return { ok: true };
}
