/** One unit of the SOL-VOL perp in program quantity (10^6 scale). */
export const UNIT = 1_000_000n;
/** The largest absolute net position the maker desk holds on one market. */
export const MAKER_LIMIT = 1_000n * UNIT;
/** The largest and the smallest quantity of one user trade. */
export const TRADE_MAX = 100n * UNIT;
export const TRADE_MIN = UNIT / 10n;
/** The keeper re-stamps the oracle when it is this many slots old (about 30 s). */
export const RESTAMP_SLOTS = 75n;
/** The keeper pushes a smaller mark move only with the re-stamp: 0.05 index points keeps the mark within 0.1% of the index and cuts pushes (5,000 lamports each) about tenfold. */
export const MIN_PUSH_MOVE_E6 = 50_000n;
