import { test } from "node:test";
import assert from "node:assert/strict";
import { largestDrop, priceAt, replayTicks } from "./replay.js";

const H = 3600;
const closes = [100, 101, 99, 80, 70, 72, 75].map((c, i) => ({ t: (i + 1) * H, c }));

test("largestDrop finds the window with the largest fall", () => {
  const d = largestDrop(closes, 2);
  assert.equal(d.i, 2);
  assert.ok(Math.abs(d.drop - (1 - 70 / 99)) < 1e-12);
});

test("priceAt is linear between closes and clamps at the ends", () => {
  assert.equal(priceAt(closes, 1.5 * H), 100.5);
  assert.equal(priceAt(closes, 4 * H), 80);
  assert.equal(priceAt(closes, 0), 100);
  assert.equal(priceAt(closes, 99 * H), 75);
});

test("replayTicks walks one past hour per 10 s and starts again after the last close", async () => {
  let now = 1000;
  const tick = replayTicks(closes, 360, () => now);
  assert.deepEqual(await tick(), { price: 100, nowS: H });
  now += 5;
  assert.deepEqual(await tick(), { price: 100.5, nowS: 1.5 * H });
  now += 55;
  assert.deepEqual(await tick(), { price: 75, nowS: 7 * H });
  now += 1;
  assert.deepEqual(await tick(), { price: 100, nowS: H });
});
