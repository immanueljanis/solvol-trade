import { LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { devnet, key } from "../src/chain.js";

/** Prints the SOL balance of each service key and tops up each oracle keeper to 1 SOL from the maker. */
const conn = await devnet();
const maker = key("maker");
const keepers = [key("keeper"), key("replay-keeper")];
for (const k of keepers) {
  const have = await conn.getBalance(k.publicKey);
  if (have >= LAMPORTS_PER_SOL || (await conn.getBalance(maker.publicKey)) < 3 * LAMPORTS_PER_SOL) continue;
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: maker.publicKey, toPubkey: k.publicKey, lamports: LAMPORTS_PER_SOL - have }));
  console.log(`top-up ${k.publicKey.toBase58()}: ${await sendAndConfirmTransaction(conn, tx, [maker])}`);
}
for (const [name, kp] of [["maker", maker], ["keeper", keepers[0]], ["replay-keeper", keepers[1]]] as const) {
  console.log(`${name} ${kp.publicKey.toBase58()} ${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL} SOL`);
}
