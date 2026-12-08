import { ComputeBudgetProgram, Connection, Keypair, Transaction, sendAndConfirmTransaction, type TransactionInstruction } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";
import { assertDevnet } from "../vendor/percolator/cluster.js";

export const RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const KEY_DIR = path.resolve(process.env.KEY_DIR ?? "keys");

/** Opens a connection at confirmed commitment and refuses every cluster but devnet (genesis hash check). */
export async function devnet(): Promise<Connection> {
  const conn = new Connection(RPC_URL, { commitment: "confirmed", disableRetryOnRateLimit: true });
  await assertDevnet(conn);
  return conn;
}

/** Loads keys/<name>.json, or makes and saves a new keypair when that file does not exist. */
export function key(name: string): Keypair {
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
