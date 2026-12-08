import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@solana/web3.js";
import { RPC_BEHIND, key, retry429, sendSigned } from "./chain.js";
import { HttpError } from "./http-error.js";

/** A fake connection whose sends fail with the given messages in order, then succeed, at the given block height. */
function rpc(failures: string[], height: number) {
  let sends = 0;
  return {
    conn: {
      sendRawTransaction: async () => {
        const f = failures[sends++];
        if (f) throw new Error(f);
        return "sig";
      },
      getBlockHeight: async () => height,
    },
    sends: () => sends,
  };
}
const raw = Buffer.from([1]);

test("sendSigned sends again while a lagging node does not know the blockhash", async () => {
  const r = rpc(["Transaction simulation failed: Blockhash not found", "Blockhash not found"], 100);
  assert.equal(await sendSigned(r.conn, raw, 200, 4, 1), "sig");
  assert.equal(r.sends(), 3);
});

test("sendSigned stops with 409 when the blockhash is past its last valid height", async () => {
  const r = rpc(["Blockhash not found"], 201);
  await assert.rejects(sendSigned(r.conn, raw, 200, 4, 1), (e) => e instanceof HttpError && e.status === 409 && e.message === "signature too late");
  assert.equal(r.sends(), 1);
});

test("sendSigned gives up after the last try with a 503 the client can show", async () => {
  const r = rpc(Array(4).fill("Blockhash not found"), 100);
  await assert.rejects(sendSigned(r.conn, raw, 200, 4, 1), (e) => e instanceof HttpError && e.status === 503 && e.message === RPC_BEHIND);
  assert.equal(r.sends(), 4);
});

test("sendSigned still retries at the last valid height, which is not expired yet", async () => {
  const r = rpc(["Blockhash not found"], 200);
  assert.equal(await sendSigned(r.conn, raw, 200, 4, 1), "sig");
  assert.equal(r.sends(), 2);
});

test("sendSigned keeps retrying when the height read itself fails", async () => {
  const r = rpc(["Blockhash not found"], 100);
  const conn = { ...r.conn, getBlockHeight: async () => Promise.reject(new Error("429 Too Many Requests")) };
  assert.equal(await sendSigned(conn, raw, 200, 4, 1), "sig");
  assert.equal(r.sends(), 2);
});

test("sendSigned throws any other send error at once", async () => {
  const r = rpc(["custom program error: 0x1"], 100);
  await assert.rejects(sendSigned(r.conn, raw, 200, 4, 1), /0x1/);
  assert.equal(r.sends(), 1);
});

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
