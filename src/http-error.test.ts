import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpError, asHttpError } from "./http-error.js";

test("asHttpError keeps an HttpError as it is", () => {
  const e = new HttpError(409, "nothing to close on that side");
  assert.equal(asHttpError(e), e);
});

test("asHttpError maps an RPC rate limit to 503 with a plain message, also when web3.js wraps it", () => {
  for (const raw of [
    '429 Too Many Requests:  {"jsonrpc":"2.0","error":{"code": 429}}',
    'failed to get recent blockhash: Error: 429 Too Many Requests: {"jsonrpc":"2.0","error":{"code": 429, "message":"Connection rate limits exceeded"}, "id": "0025dd04-60b8-4d80-a55f-0ceb8be2af3d" }',
  ]) {
    const e = asHttpError(new Error(raw));
    assert.equal(e.status, 503);
    assert.equal(e.message, "The devnet RPC is busy. Try again in a few seconds.");
  }
});

test("asHttpError maps any other error to 500 with a fixed message, so no RPC URL or internal detail reaches the client", () => {
  const e = asHttpError(new Error("request to https://devnet.example-rpc.com/?api-key=secret failed"));
  assert.equal(e.status, 500);
  assert.equal(e.message, "The server could not do this. Try again.");
});
