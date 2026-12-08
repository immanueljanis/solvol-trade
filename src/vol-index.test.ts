import { test } from "node:test";
import assert from "node:assert/strict";
import { HOURS_PER_YEAR, encodeE6, liveVariance, settle, settledPath, toIndex, type Close } from "./vol-index.js";

const HOUR = 3600;

/** Hourly closes that start at 100 and follow the given log returns. */
function path(returns: number[]): Close[] {
  const out: Close[] = [{ t: 0, c: 100 }];
  for (const r of returns) out.push({ t: out.length * HOUR, c: out[out.length - 1].c * Math.exp(r) });
  return out;
}

test("constant price goes toward 0 and never below", () => {
  const closes = path([...Array(24).fill(0.01), ...Array(720).fill(0)]);
  const index = toIndex(settle(closes));
  assert.ok(index >= 0 && index < 0.01, `index ${index}`);
});

test("alternating returns of 60% annual vol settle at 60.0 ± 0.1", () => {
  const r = 0.6 / Math.sqrt(HOURS_PER_YEAR);
  const closes = path(Array.from({ length: 720 }, (_, i) => (i % 2 ? -r : r)));
  assert.ok(Math.abs(toIndex(settle(closes)) - 60) < 0.1);
});

test("a 3% move 30 minutes into the hour from 60 gives 75.8 ± 0.1", () => {
  const v = (0.6 * 0.6) / HOURS_PER_YEAR;
  const live = toIndex(liveVariance(v, 100, 103, 0.5));
  assert.ok(Math.abs(live - 75.8) < 0.1, `live ${live}`);
});

test("no jump across the hour close when the price does not move", () => {
  const v = (0.6 * 0.6) / HOURS_PER_YEAR;
  const last = 100;
  const price = 101.5;
  const before = toIndex(liveVariance(v, last, price, 0.999999));
  const settledNext = liveVariance(v, last, price, 1);
  const after = toIndex(liveVariance(settledNext, price, price, 0.000001));
  assert.ok(Math.abs(before - toIndex(settledNext)) < 0.01);
  assert.ok(Math.abs(after - toIndex(settledNext)) < 0.01);
});

test("a gap of k hours counts as one return with k decays", () => {
  const r = 0.02;
  const withGap: Close[] = [...path(Array(30).fill(0.001))];
  const last = withGap[withGap.length - 1];
  withGap.push({ t: last.t + 3 * HOUR, c: last.c * Math.exp(r) });
  const base = settle(withGap.slice(0, -1));
  const expected = liveVariance(base, last.c, last.c * Math.exp(r), 3);
  assert.ok(Math.abs(settle(withGap) - expected) < 1e-15);
});

test("encode 61.25 vol points as 61250000", () => {
  assert.equal(encodeE6(61.25), 61_250_000n);
});

test("the settled path ends at the settled index and has one point per close after the seed", () => {
  const r = 0.01;
  const closes = path(Array.from({ length: 100 }, (_, i) => (i % 3 ? r : -2 * r)));
  const p = settledPath(closes);
  assert.equal(p.length, closes.length - 25);
  assert.equal(p[p.length - 1].index, toIndex(settle(closes)));
  assert.equal(p[0].t, closes[25].t);
});
