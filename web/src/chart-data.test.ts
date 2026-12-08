import assert from "node:assert/strict";
import { test } from "node:test";
import { settledPath } from "../../src/vol-index";
import { chartData, fillMarks } from "./chart-data";

const H = 3600;
const closes = Array.from({ length: 40 }, (_, i) => ({ t: 1_000 * H + i * H, c: 100 * (1 + 0.01 * Math.sin(i)) }));

test("chartData gives one index point and one move per settled hour, then the live point", () => {
  const last = closes[closes.length - 1];
  const { index, moves } = chartData(closes, last.t + 600, 77, last.c * 1.02);
  const settled = settledPath(closes);
  assert.equal(index.length, settled.length + 1);
  assert.deepEqual(index.map((p) => p.t), moves.map((p) => p.t));
  assert.equal(index[0].value, settled[0].index);
  assert.deepEqual(index.at(-1), { t: last.t + 600, value: 77 });
  const live = moves.at(-1)!;
  assert.equal(live.live, true);
  assert.ok(Math.abs(live.signed - 2) < 1e-9 && Math.abs(live.value - 2) < 1e-9);
  const first = moves[0];
  const i = closes.findIndex((c) => c.t === first.t);
  assert.ok(Math.abs(first.signed - (closes[i].c / closes[i - 1].c - 1) * 100) < 1e-9);
  assert.equal(first.value, Math.abs(first.signed));
});

test("chartData ignores closes after now and adds no live point on a close", () => {
  const now = closes[30].t;
  const { index } = chartData(closes, now, 50);
  assert.equal(index.at(-1)!.t, now);
  assert.equal(index.length, settledPath(closes.slice(0, 31)).length);
});

test("chartData is empty with fewer than 26 past closes", () => {
  assert.deepEqual(chartData(closes, closes[24].t, 50), { index: [], moves: [] });
});

test("fillMarks puts each fill on the first chart time at or after it, drops fills before the first hour, and draws mine last", () => {
  const f = (t: number, owner: string) => ({ t, owner, market: "live" as const, side: "long" as const, close: false, qty: 1, price: 90, signature: "s" });
  const fills = [f(7000, "me"), f(7300, "x"), f(100, "x"), f(10950, "me"), f(10900, "x"), f(20000, "x")];
  const marks = fillMarks(fills, [7200, 10800, 11000], "me");
  assert.deepEqual(marks.map((m) => [m.time, m.mine]), [[7200, true], [10800, false], [11000, false], [11000, false], [11000, true]]);
});
