import { ComputeBudgetProgram, Connection, Keypair, Transaction, sendAndConfirmTransaction, type TransactionInstruction } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";
import { assertDevnet } from "../vendor/percolator/cluster.js";
import { HttpError } from "./http-error.js";

export const RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const KEY_DIR = path.resolve(process.env.KEY_DIR ?? "keys");
/** A blockhash stays valid for about 60 s; pushes reuse one for 20 s to save an RPC call each. */
const BLOCKHASH_REUSE_MS = 20_000;
let recent = { hash: "", at: 0 };

/**
 * A fetch for the RPC client that sends a request again when the RPC answers 429 (rate limit), after waitMs, 2·waitMs
 * and 4·waitMs, then returns the last answer as it is. The public devnet RPC limits each IP, and a bounded retry here
 * covers every call (keeper, transaction builds, relay) instead of failing the user's step.
 */
export function retry429(f: typeof fetch = fetch, waitMs = 500): typeof fetch {
  return async (input, init) => {
    for (let i = 0; ; i++) {
      const res = await f(input, init);
      if (res.status !== 429 || i === 3) return res;
      await new Promise((r) => setTimeout(r, waitMs * 2 ** i));
    }
  };
}

/** Opens a connection at confirmed commitment and refuses every cluster but devnet (genesis hash check). */
export async function devnet(): Promise<Connection> {
  const conn = new Connection(RPC_URL, { commitment: "confirmed", disableRetryOnRateLimit: true, fetch: retry429() });
  await assertDevnet(conn);
  return conn;
}

/**
 * Loads the named keypair. On a host, DESK_KEYS holds every desk key as JSON ({ "maker": [64 bytes], ... }), and a
 * missing name throws: a new keypair there would not be the oracle authority or the funded maker. Without DESK_KEYS it
 * loads keys/<name>.json, or makes and saves a new keypair when that file does not exist.
 */
export function key(name: string, env = process.env.DESK_KEYS): Keypair {
  if (env) {
    const bytes = (JSON.parse(env) as Record<string, number[] | undefined>)[name];
    if (!bytes) throw new Error(`DESK_KEYS has no key "${name}"`);
    return Keypair.fromSecretKey(Uint8Array.from(bytes));
  }
  const file = path.join(KEY_DIR, `${name}.json`);
  if (fs.existsSync(file)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
  const kp = Keypair.generate();
  fs.mkdirSync(KEY_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

/** Sends the instructions as one transaction with a compute limit, signed by the payer and the extra signers. */
export function send(conn: Connection, payer: Keypair, ixs: TransactionInstruction[], signers: Keypair[] = [], units = 800_000): Promise<string> {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units }), ...ixs);
  return sendAndConfirmTransaction(conn, tx, [payer, ...signers], { commitment: "confirmed" });
}

/** The preflight error when the simulating RPC node does not know the blockhash: it lags, or the blockhash expired. */
const BLOCKHASH_NOT_FOUND = /blockhash not found/i;

/**
 * Sends a transaction the user signed. A load-balanced RPC can run the preflight on a node that lags the node that gave
 * the blockhash; that "Blockhash not found" is sent again, up to `tries` sends `gapMs` apart. When the block height is
 * past `lastValidBlockHeight`, the blockhash expired and no retry can land it: 409 "signature too late" tells the
 * client to build and sign a new one. A height read that fails counts as "not expired", so the retry goes on. When the
 * last try still fails, the RPC is behind for longer than the retries: 503 with a sentence the client shows as it is.
 * Sending the same signed bytes again is safe: the cluster keeps one transaction per signature.
 */
export async function sendSigned(conn: Pick<Connection, "sendRawTransaction" | "getBlockHeight">, raw: Buffer, lastValidBlockHeight: number, tries = 4, gapMs = 1000): Promise<string> {
  for (let i = 1; ; i++) {
    try {
      return await conn.sendRawTransaction(raw);
    } catch (e) {
      if (!BLOCKHASH_NOT_FOUND.test(e instanceof Error ? e.message : String(e))) throw e;
      const height = await conn.getBlockHeight("confirmed").catch(() => 0);
      if (height > lastValidBlockHeight) throw new HttpError(409, "signature too late");
      if (i >= tries) throw new HttpError(503, RPC_BEHIND);
      await new Promise((r) => setTimeout(r, gapMs));
    }
  }
}

/** The 503 text when the RPC still does not know a fresh blockhash after every resend. */
export const RPC_BEHIND = "The devnet RPC is behind right now. Try again in a few seconds.";

/**
 * Sends the instructions and returns the signature without waiting for confirmation. For repeated pushes whose next
 * round reads the chain state again, so a lost transaction is retried by the next round at no extra RPC cost.
 */
export async function push(conn: Connection, payer: Keypair, ixs: TransactionInstruction[], units = 200_000): Promise<string> {
  if (Date.now() - recent.at > BLOCKHASH_REUSE_MS) recent = { hash: (await conn.getLatestBlockhash("confirmed")).blockhash, at: Date.now() };
  const tx = new Transaction({ feePayer: payer.publicKey, recentBlockhash: recent.hash }).add(ComputeBudgetProgram.setComputeUnitLimit({ units }), ...ixs);
  tx.sign(payer);
  return conn.sendRawTransaction(tx.serialize(), { preflightCommitment: "confirmed" });
}
