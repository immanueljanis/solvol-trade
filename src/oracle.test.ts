import { test } from "node:test";
import assert from "node:assert/strict";
import { maxStep, nextPrice, shouldPush } from "./oracle.js";

const MARK = 60_000_000n;

test("one slot after the last update allows half the step", () => {
  assert.equal(maxStep(MARK, 500n, 1n), 1_500_000n);
  assert.equal(maxStep(MARK, 500n, 2n), 3_000_000n);
});

test("a small change lands in one update", () => {
  assert.equal(nextPrice(MARK, 61_000_000n, 500n, 2n, false), 61_000_000n);
});

test("a large change is clamped in both directions", () => {
  assert.equal(nextPrice(MARK, 90_000_000n, 500n, 2n, false), 63_000_000n);
  assert.equal(nextPrice(MARK, 30_000_000n, 500n, 1n, false), 58_500_000n);
});

test("an empty market takes the target at once", () => {
  assert.equal(nextPrice(MARK, 120_000_000n, 500n, 1n, true), 120_000_000n);
});

test("shouldPush skips a move under 0.05 index points until the oracle is RESTAMP_SLOTS old", () => {
  assert.equal(shouldPush(96_000_000n, 96_040_000n, 10n), false);
  assert.equal(shouldPush(96_000_000n, 96_050_000n, 10n), true);
  assert.equal(shouldPush(96_000_000n, 95_950_000n, 10n), true);
  assert.equal(shouldPush(96_000_000n, 96_000_000n, 74n), false);
  assert.equal(shouldPush(96_000_000n, 96_000_000n, 75n), true);
});
