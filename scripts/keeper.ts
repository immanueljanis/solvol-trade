import { PublicKey } from "@solana/web3.js";
import { devnet, key } from "../src/chain.js";
import { startKeeper } from "../src/keeper.js";
import { loadManifest } from "../src/manifest.js";
import { binanceCloses, liveTicks } from "../src/prices.js";

const conn = await devnet();
const m = loadManifest();
const state = await startKeeper({
  name: "live",
  conn,
  percolator: new PublicKey(m.percolator),
  market: new PublicKey(m.markets.live!.market),
  makerPortfolio: new PublicKey(m.maker!.portfolio!),
  oracle: key("keeper"),
  dataDir: "data",
  bootstrap: () => binanceCloses(Date.now() / 1000 - 30 * 86400),
  source: liveTicks("SOL"),
});
setInterval(async () => {
  const s = state();
  const age = s.lastPushSlot === undefined ? "-" : String((await conn.getSlot("confirmed")) - s.lastPushSlot);
  console.log(`${new Date().toISOString()} live ${s.live.toFixed(3)} settled ${s.settled.toFixed(3)} mark ${s.mark?.toFixed(3)} price ${s.price?.toFixed(3)} push age ${age} slots${s.error ? ` error ${s.error}` : ""}`);
}, 10_000);
