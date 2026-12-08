import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@solana/web3.js";
import { key, retry429 } from "./chain.js";

/** A fake fetch that answers with the given statuses in order and counts its calls. */
function fake(statuses: number[]) {
  let calls = 0;
  const f = (async () => new Response("{}", { status: statuses[Math.min(calls++, statuses.length - 1)] })) as typeof fetch;
  return { f, calls: () => calls };
}

test("retry429 sends again after a 429 and returns the first other answer", async () => {
  const s = fake([429, 429, 200]);
  const res = await retry429(s.f, 1)("http://rpc");
  assert.equal(res.status, 200);
  assert.equal(s.calls(), 3);
});

test("retry429 stops after 4 tries and returns the 429", async () => {
  const s = fake([429]);
  const res = await retry429(s.f, 1)("http://rpc");
  assert.equal(res.status, 429);
  assert.equal(s.calls(), 4);
});

test("retry429 returns other errors at once", async () => {
  const s = fake([500, 200]);
  assert.equal((await retry429(s.f, 1)("http://rpc")).status, 500);
  assert.equal(s.calls(), 1);
});

test("key reads the named keypair from DESK_KEYS", () => {
  const kp = Keypair.generate();
  const env = JSON.stringify({ maker: Array.from(kp.secretKey) });
  assert.equal(key("maker", env).publicKey.toBase58(), kp.publicKey.toBase58());
});

test("key throws when DESK_KEYS has no such name, and makes no new keypair", () => {
  assert.throws(() => key("keeper", JSON.stringify({ maker: [] })), /DESK_KEYS has no key "keeper"/);
});
