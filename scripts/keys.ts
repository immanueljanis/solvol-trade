import { LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { devnet, key } from "../src/chain.js";
import { MARKET_SETUP } from "../src/manifest.js";

/** Each keeper is topped up to this balance; a push costs 5,000 lamports and a keeper pushes about 120 times an hour. */
const KEEPER_SOL = 0.3 * LAMPORTS_PER_SOL;
/** The maker keeps at least this balance for faucet and relay fees. */
const MAKER_RESERVE = 1 * LAMPORTS_PER_SOL;

/** Prints the SOL balance of each service key and tops up each oracle keeper of MARKET_SETUP from the maker. */
const conn = await devnet();
const maker = key("maker");
const keepers = Object.values(MARKET_SETUP).map((s) => [s.oracleKey, key(s.oracleKey)] as const);
for (const [, k] of keepers) {
  const have = await conn.getBalance(k.publicKey);
  if (have >= KEEPER_SOL || (await conn.getBalance(maker.publicKey)) < MAKER_RESERVE + KEEPER_SOL) continue;
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: maker.publicKey, toPubkey: k.publicKey, lamports: KEEPER_SOL - have }));
  console.log(`top-up ${k.publicKey.toBase58()}: ${await sendAndConfirmTransaction(conn, tx, [maker])}`);
}
for (const [name, kp] of [["maker", maker] as const, ...keepers]) {
  console.log(`${name} ${kp.publicKey.toBase58()} ${(await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL} SOL`);
}
