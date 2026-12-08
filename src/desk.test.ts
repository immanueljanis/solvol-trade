import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTrade } from "./desk.js";
import { MAKER_LIMIT, TRADE_MAX, UNIT } from "./limits.js";

const fresh = { markAgeSlots: 10n, feedAgeS: 2, mark: 60_000_000n, target: 60_100_000n, maxMoveBps: 500n };
const pct = (p: bigint) => (MAKER_LIMIT * p) / 100n;

test("maker short 95% refuses a long of 10% and offers 5%", () => {
  assert.deepEqual(checkTrade({ ...fresh, makerNet: -pct(95n), qty: pct(10n) }), { ok: false, reason: "maker limit", max: pct(5n) });
});

test("maker short 95% accepts a short", () => {
  assert.deepEqual(checkTrade({ ...fresh, makerNet: -pct(95n), qty: -10n * UNIT }), { ok: true });
});

test("refuses a trade above the per-trade maximum", () => {
  assert.deepEqual(checkTrade({ ...fresh, makerNet: 0n, qty: TRADE_MAX + 1n }), { ok: false, reason: "size", max: TRADE_MAX });
});

test("refuses a trade below 0.1 unit", () => {
  assert.equal(checkTrade({ ...fresh, makerNet: 0n, qty: UNIT / 20n }).ok, false);
});

test("refuses when the oracle is 2 minutes old", () => {
  assert.deepEqual(checkTrade({ ...fresh, markAgeSlots: 300n, makerNet: 0n, qty: UNIT }), { ok: false, reason: "stale index" });
});

test("refuses when the price feed has not answered for longer than MAX_PRICE_AGE_S, although the oracle is re-stamped", () => {
  assert.deepEqual(checkTrade({ ...fresh, feedAgeS: 121, makerNet: 0n, qty: UNIT }), { ok: false, reason: "stale index" });
  assert.deepEqual(checkTrade({ ...fresh, feedAgeS: 120, makerNet: 0n, qty: UNIT }), { ok: true });
});

test("refuses when the mark is further from the index than one step", () => {
  assert.deepEqual(checkTrade({ ...fresh, target: 70_000_000n, makerNet: 0n, qty: UNIT }), { ok: false, reason: "stale index" });
});
