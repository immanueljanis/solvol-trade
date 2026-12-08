import { LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { devnet, key } from "../src/chain.js";

const conn = await devnet();
const maker = key("maker");
const keeper = key("keeper");
const keeperMin = LAMPORTS_PER_SOL;
const keeperLamports = await conn.getBalance(keeper.publicKey);
const makerLamports = await conn.getBalance(maker.publicKey);
if (keeperLamports < keeperMin && makerLamports > 3 * LAMPORTS_PER_SOL) {
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: maker.publicKey, toPubkey: keeper.publicKey, lamports: keeperMin }));
  console.log(`keeper top-up: ${await sendAndConfirmTransaction(conn, tx, [maker])}`);
}
for (const [name, kp] of [["maker", maker], ["keeper", keeper]] as const) {
  console.log(`${name} ${kp.publicKey.toBase58()} ${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL} SOL`);
}
