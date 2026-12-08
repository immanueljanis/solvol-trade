import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpError, asHttpError } from "./http-error.js";

test("asHttpError keeps an HttpError as it is", () => {
  const e = new HttpError(409, "nothing to close on that side");
  assert.equal(asHttpError(e), e);
});

test("asHttpError maps an RPC rate limit to 503 with a plain message", () => {
  const e = asHttpError(new Error('429 Too Many Requests:  {"jsonrpc":"2.0","error":{"code": 429}}'));
  assert.equal(e.status, 503);
  assert.equal(e.message, "The devnet RPC is busy. Try again in a few seconds.");
});

test("asHttpError maps any other error to 500 with its message cut to 300 characters", () => {
  const e = asHttpError(new Error("x".repeat(400)));
  assert.equal(e.status, 500);
  assert.equal(e.message.length, 300);
});
