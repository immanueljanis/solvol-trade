import { test } from "node:test";
import assert from "node:assert/strict";
import { ADL_ONE, SIDE } from "../vendor/percolator/constants.js";
import { averageEntry, fillEntry, makerFunding, portfolioTotals, signedQty, unsettledPnl } from "./position.js";

const fill = (side: "long" | "short", qty: number, price: number, close = false) => ({ t: 0, side, qty, price, close });

test("average entry weights the opens on one side by size", () => {
  assert.deepEqual(averageEntry([fill("long", 2, 90), fill("long", 2, 100)]), { qty: 4, entry: 95 });
});

test("a partial close keeps the entry, and a full close makes the position flat", () => {
  assert.deepEqual(averageEntry([fill("short", 4, 120), fill("short", 1, 110, true)]), { qty: -3, entry: 120 });
  assert.deepEqual(averageEntry([fill("long", 4, 90), fill("long", 4, 99, true)]), { qty: 0, entry: 0 });
});

test("an open on the other side reduces first, then a flip starts a new entry at its price", () => {
  assert.deepEqual(averageEntry([fill("long", 3, 90), fill("short", 1, 95)]), { qty: 2, entry: 90 });
  assert.deepEqual(averageEntry([fill("long", 3, 90), fill("short", 5, 95)]), { qty: -2, entry: 95 });
});

test("a new open after a flat position does not mix with the old entry", () => {
  assert.deepEqual(averageEntry([fill("long", 2, 80), fill("long", 2, 85, true), fill("long", 1, 100)]), { qty: 1, entry: 100 });
});

test("a fill whose size before differs from the record resyncs the size, with no known entry until flat", () => {
  const closeAll = { ...fill("long", 2, 95, true), before: 2 };
  assert.deepEqual(averageEntry([closeAll]), { qty: 0, entry: 0 });
  assert.deepEqual(averageEntry([closeAll, { ...fill("long", 1, 100), before: 0 }]), { qty: 1, entry: 100 });
  assert.deepEqual(averageEntry([{ ...fill("long", 1, 100), before: 2 }]), { qty: 3, entry: null });
  assert.deepEqual(averageEntry([{ ...fill("long", 2, 90), before: 0 }, { ...fill("long", 2, 100), before: 2 }]), { qty: 4, entry: 95 });
});

test("a before one trade stale keeps the entry; an unknown entry stays unknown on a reduce and is known again after a flip", () => {
  assert.deepEqual(averageEntry([{ ...fill("long", 1, 100), before: 0 }, { ...fill("long", 1, 110), before: 0 }]), { qty: 2, entry: 105 });
  const lost = { ...fill("long", 1, 100), before: 2 };
  assert.deepEqual(averageEntry([lost, fill("long", 1, 90, true)]), { qty: 2, entry: null });
  assert.deepEqual(averageEntry([lost, fill("short", 5, 90)]), { qty: -2, entry: 90 });
});

test("a lost close and a re-open long after it start a new entry at the re-open price", () => {
  const fills = [{ ...fill("long", 1, 100), before: 0, t: 1000 }, { ...fill("long", 1, 150), before: 0, t: 9000 }];
  assert.deepEqual(averageEntry(fills), { qty: 1, entry: 150 });
  assert.equal(fillEntry(1, fills, 9005), 150);
});

test("a short records a negative size before, and a stale one keeps the entry", () => {
  const fills = [{ ...fill("short", 2, 120), before: 0, t: 0 }, { ...fill("short", 1, 90), before: 0, t: 20 }];
  assert.deepEqual(averageEntry(fills), { qty: -3, entry: 110 });
  assert.deepEqual(averageEntry([...fills, { ...fill("short", 3, 100, true), before: -3, t: 40 }]), { qty: 0, entry: 0 });
});

test("fillEntry gives the fill entry only when the fills match the chain's size", () => {
  assert.equal(fillEntry(-3, [fill("short", 4, 120), fill("short", 1, 110, true)], 60), 120);
  assert.equal(fillEntry(2, [fill("long", 1, 100)], 60), null);
  assert.equal(fillEntry(0.0005, [fill("long", 1, 100), fill("long", 1, 105, true)], 60), null);
  assert.equal(fillEntry(3, [{ ...fill("long", 1, 100), before: 2 }], 60), null);
});

test("fillEntry still matches when the chain read lags the newest fill, but only for 10 seconds after it", () => {
  const two = [fill("long", 1, 100), { ...fill("long", 1, 110), t: 50 }];
  assert.equal(fillEntry(1, two, 55), 100);
  assert.equal(fillEntry(2, two, 55), 105);
  assert.equal(fillEntry(1, two, 61), null);
});

const market = { adlLong: ADL_ONE, adlShort: ADL_ONE / 2n, kLong: 5_000_000n * 10_000n, kShort: -5_000_000n * 10_000n, abi: "v2" as const };

test("signed quantity follows the side and the ADL factor", () => {
  assert.equal(signedQty(market, { side: SIDE.LONG, rawBasis: 2_000_000n }), 2_000_000n);
  assert.equal(signedQty(market, { side: SIDE.SHORT, rawBasis: 2_000_000n }), -1_000_000n);
  assert.equal(signedQty(market, { side: SIDE.FLAT, rawBasis: 0n }), 0n);
});

test("unsettled PnL of 10 units after K moved by 5 vol points is +50 / -50 USDC", () => {
  assert.equal(unsettledPnl(market, { side: SIDE.LONG, rawBasis: 10_000_000n, entryK: 0n }), 50_000_000n);
  assert.equal(unsettledPnl(market, { side: SIDE.SHORT, rawBasis: 10_000_000n, entryK: 0n }), -50_000_000n);
});

test("maker short half its limit makes longs pay half the cap", () => {
  assert.deepEqual(makerFunding(-50n, 100n, 1_000n), { sign: 0, e6: 500n });
});

test("maker long beyond its limit makes shorts pay the full cap", () => {
  assert.deepEqual(makerFunding(250n, 100n, 1_000n), { sign: 1, e6: 1_000n });
});

test("a flat maker passes no funding", () => {
  assert.deepEqual(makerFunding(0n, 100n, 1_000n), { sign: 0, e6: 0n });
});

test("portfolio totals count the locked maintenance margin as the owner's collateral", () => {
  const p = { capital: 470_924_505n, totalLockedMm: 28_978_898n, totalIm: 33_808_714n };
  assert.deepEqual(portfolioTotals(p, -1_500_000n), { collateral: 499_903_403n, equity: 498_403_403n, free: 466_094_689n });
  assert.equal(portfolioTotals({ capital: 1n, totalLockedMm: 0n, totalIm: 5n }, 0n).free, 0n);
});
