import { Connection } from "@solana/web3.js";
import { MAINNET_RPC_URL, binanceCloses, pythPrice } from "../src/prices.js";
import { liveVariance, settle, toIndex } from "../src/vol-index.js";

const now = Date.now() / 1000;
const closes = await binanceCloses(now - 30 * 86400, now);
const v = settle(closes);
const last = closes[closes.length - 1];
const pyth = await pythPrice(new Connection(MAINNET_RPC_URL, "confirmed"), undefined, now);
const live = liveVariance(v, last.c, pyth.price, (now - last.t) / 3600);
console.log(`closes ${closes.length}, last close ${new Date(last.t * 1000).toISOString()} at ${last.c}`);
console.log(`pyth SOL/USD ${pyth.price.toFixed(4)} ± ${pyth.conf.toFixed(4)}, published ${Math.round(now - pyth.publishTime)} s ago`);
console.log(`settled index ${toIndex(v).toFixed(4)}, live index ${toIndex(live).toFixed(4)}`);
