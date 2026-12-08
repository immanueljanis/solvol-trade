import { test } from "node:test";
import assert from "node:assert/strict";
import { SOL_USD_FEED_ID, decodePriceUpdate } from "./prices.js";

/** A PriceUpdateV2 account body with full verification and the given fields. */
function account(price: bigint, conf: bigint, expo: number, publishTime: bigint, level = 1): Buffer {
  const b = Buffer.alloc(134);
  b[40] = level;
  Buffer.from(SOL_USD_FEED_ID, "hex").copy(b, 41);
  b.writeBigInt64LE(price, 73);
  b.writeBigUInt64LE(conf, 81);
  b.writeInt32LE(expo, 89);
  b.writeBigInt64LE(publishTime, 93);
  return b;
}

test("decodes the measured SOL/USD update", () => {
  const p = decodePriceUpdate(account(5951545396n, 1476604n, -8, 1796705255n));
  assert.ok(Math.abs(p.price - 59.51545396) < 1e-9);
  assert.ok(Math.abs(p.conf - 0.01476604) < 1e-9);
  assert.equal(p.publishTime, 1796705255);
});

test("refuses a partly verified update", () => {
  assert.throws(() => decodePriceUpdate(account(1n, 1n, -8, 1n, 0)), /not fully verified/);
});

test("refuses another feed", () => {
  const b = account(1n, 1n, -8, 1n);
  b[41] ^= 0xff;
  assert.throws(() => decodePriceUpdate(b), /not the expected feed/);
});
