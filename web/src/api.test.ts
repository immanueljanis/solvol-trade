import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { api } from "./api";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** A fetch whose server never answers: it settles only when the caller aborts. */
const hangingFetch = ((_path: string, init?: RequestInit) =>
  new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)))) as typeof fetch;

test("api rejects with a TimeoutError when the server does not answer", { timeout: 2000 }, async () => {
  globalThis.fetch = hangingFetch;
  await assert.rejects(api("/api/account?owner=x", undefined, 10), { name: "TimeoutError" });
});

test("api rejects with a TimeoutError when the body stops halfway", { timeout: 2000 }, async () => {
  globalThis.fetch = (async (_path: string, init?: RequestInit) =>
    ({ ok: true, status: 200, json: () => hangingFetch("", init) }) as unknown as Response) as typeof fetch;
  await assert.rejects(api("/api/market?m=live", undefined, 10), { name: "TimeoutError" });
});

test("api returns the JSON of an answer that comes in time", async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 })) as typeof fetch;
  assert.deepEqual(await api("/api/market?m=live", undefined, 1000), { ok: 1 });
});
