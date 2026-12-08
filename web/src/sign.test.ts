import assert from "node:assert/strict";
import { test } from "node:test";
import { SIGN_TIMEOUT, signWithin } from "./sign";

test("signWithin returns the signature that comes in time", async () => {
  assert.equal(await signWithin(Promise.resolve("signed"), 50), "signed");
});

test("signWithin rejects with the timeout when the wallet does not answer", async () => {
  await assert.rejects(signWithin(new Promise(() => {}), 5), { message: SIGN_TIMEOUT });
});

test("signWithin passes the wallet's own refusal through", async () => {
  await assert.rejects(signWithin(Promise.reject(new Error("User rejected the request.")), 50), /rejected/);
});
