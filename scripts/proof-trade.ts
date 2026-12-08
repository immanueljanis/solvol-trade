import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { devnet, key, send } from "../src/chain.js";
import { loadManifest } from "../src/manifest.js";
import { nextPrice } from "../src/oracle.js";
import { PORTFOLIO_SIZE, TRADE_MODE } from "../vendor/percolator/constants.js";
import { depositCollateral, initPortfolio, trade, updateOracle } from "../vendor/percolator/instructions.js";
import { parseMarket, parsePortfolio } from "../vendor/percolator/parsers.js";
import { withLegRefresh } from "../vendor/percolator/refresh.js";

const QTY = 1_000_000n;
const TRADER_COLLATERAL = 500_000_000n;
const target = BigInt(Math.round(Number(process.argv[2] ?? "100") * 1e6));

/** Reads and decodes a percolator account. */
async function read<T>(conn: Connection, k: PublicKey, parse: (b: Buffer) => T): Promise<T> {
  return parse((await conn.getAccountInfo(k, "confirmed"))!.data as Buffer);
}

const conn = await devnet();
const m = loadManifest();
const P = new PublicKey(m.percolator);
const dex = new PublicKey(m.dex!);
const mint = new PublicKey(m.mint!);
const market = new PublicKey(m.markets.live!.market);
const makerPfl = new PublicKey(m.maker!.portfolio!);
const maker = key("maker");
const keeper = key("keeper");
const trader = key("test-trader");

for (let i = 0; i < 60; i++) {
  const mk = await read(conn, market, parseMarket);
  if (mk.markPrice === target && i > 0) break;
  const slot = BigInt(await conn.getSlot("confirmed"));
  const dt = slot > mk.lastOracleSlot ? slot - mk.lastOracleSlot : 1n;
  const empty = mk.oiLong === 0n && mk.oiShort === 0n;
  const price = nextPrice(mk.markPrice, target, mk.maxMoveBps, dt, empty);
  await send(conn, keeper, [updateOracle(P, { market, oracleAuth: keeper.publicKey, price })], [], 200_000).catch((e) => console.log(`push skipped: ${(e as Error).message.slice(0, 120)}`));
}
console.log(`mark ${Number((await read(conn, market, parseMarket)).markPrice) / 1e6}`);

const pfl = Keypair.generate();
await send(conn, maker, [
  SystemProgram.createAccount({ fromPubkey: maker.publicKey, newAccountPubkey: pfl.publicKey, lamports: await conn.getMinimumBalanceForRentExemption(PORTFOLIO_SIZE), space: PORTFOLIO_SIZE, programId: P }),
  initPortfolio(P, { dex, portfolio: pfl.publicKey, owner: trader.publicKey }),
  depositCollateral(P, { dex, mint, vault: new PublicKey(m.vault!) }, { portfolio: pfl.publicKey, depositor: maker.publicKey, sourceToken: getAssociatedTokenAddressSync(mint, maker.publicKey), amount: TRADER_COLLATERAL }),
], [pfl, trader]);
console.log(`trader portfolio ${pfl.publicKey.toBase58()} with ${Number(TRADER_COLLATERAL) / 1e6} USDC`);

await send(conn, keeper, [updateOracle(P, { market, oracleAuth: keeper.publicKey, price: target })], [], 200_000).catch(() => undefined);
const { instructions } = await withLegRefresh(conn, [trade(P, { dex, market, longPortfolio: pfl.publicKey, longOwner: trader.publicKey, shortPortfolio: makerPfl, shortOwner: maker.publicKey, mode: TRADE_MODE.OPEN, qty: QTY })], { percolator: P });
console.log(`trade ${await send(conn, maker, instructions, [trader])}`);

const mk = await read(conn, market, parseMarket);
for (const [name, k] of [["trader", pfl.publicKey], ["maker", makerPfl]] as const) {
  const p = await read(conn, k, parsePortfolio);
  const leg = p.legs.find((l) => l.market.equals(market));
  console.log(`${name}: ${leg?.sideName ?? "flat"} rawBasis ${leg?.rawBasis ?? 0n}, capital ${Number(p.capital) / 1e6}, im ${Number(p.totalIm) / 1e6}`);
}
console.log(`market mark ${Number(mk.markPrice) / 1e6}, oi long ${mk.oiLong}, oi short ${mk.oiShort}`);
