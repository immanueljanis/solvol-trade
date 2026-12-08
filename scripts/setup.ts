import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { devnet, key, send } from "../src/chain.js";
import { MARKET_SETUP, loadManifest, saveManifest, type MarketName } from "../src/manifest.js";
import { ASSETS, binanceCloses } from "../src/prices.js";
import { encodeE6, settle, toIndex } from "../src/vol-index.js";
import { LEAN_ABI, packFundingCapV2 } from "../vendor/percolator/abi.js";
import { PORTFOLIO_SIZE } from "../vendor/percolator/constants.js";
import { createMarketV2, depositCollateral, deriveDexVault, initDexV2, initPortfolio, marketParamsV2Problem, type MarketParamsV2 } from "../vendor/percolator/instructions.js";
import { parseDex, parseMarket, parsePortfolio } from "../vendor/percolator/parsers.js";

const USDC = 1_000_000n;
const MAKER_MINT = 1_000_000n * USDC;
const MAKER_COLLATERAL = 100_000n * USDC;
const FUNDING_CAP_BPS_PER_8H = 100;
const V2 = LEAN_ABI.v2;

/** The D6 parameters of every SOL-VOL market. The maker key owns the fees, the insurance and the buffer. */
function solvolParams(initPrice: bigint, maker: PublicKey): MarketParamsV2 {
  return {
    initPrice, imBps: 3500n, mmBps: 3000n, liqFeeBps: 50n, tradeFeeBps: 10n, maxMoveBps: 500n,
    maxOi: 1_000_000_000_000n, maxStaleness: 9000n, minMm: USDC,
    rewardRecipient: maker, fundingCfg: packFundingCapV2(FUNDING_CAP_BPS_PER_8H), insuranceAuth: maker, bufferAuth: maker,
  };
}

/** Rent for a new account of the given size. */
const rent = (conn: Connection, size: number) => conn.getMinimumBalanceForRentExemption(size);

const marketName = (process.argv[2] ?? "live") as MarketName;
const conn = await devnet();
const maker = key("maker");
if (!MARKET_SETUP[marketName]) throw new Error(`unknown market ${marketName}; use one of ${Object.keys(MARKET_SETUP).join(", ")}`);
const oracle = key(MARKET_SETUP[marketName].oracleKey);
const m = loadManifest();
const P = new PublicKey(m.percolator);
const program = await conn.getAccountInfo(P);
if (!program?.executable) throw new Error(`percolator ${P.toBase58()} is not an executable program on devnet`);

if (!m.mint) {
  m.mint = (await createMint(conn, maker, maker.publicKey, null, 6)).toBase58();
  saveManifest(m);
  console.log(`mint ${m.mint}`);
}
const mint = new PublicKey(m.mint);
const makerAta = await getOrCreateAssociatedTokenAccount(conn, maker, mint, maker.publicKey);
if (makerAta.amount < MAKER_COLLATERAL) await mintTo(conn, maker, mint, makerAta.address, maker, MAKER_MINT);

if (!m.dex) {
  const dex = Keypair.generate();
  await send(conn, maker, [
    SystemProgram.createAccount({ fromPubkey: maker.publicKey, newAccountPubkey: dex.publicKey, lamports: await rent(conn, V2.sizes.dex), space: V2.sizes.dex, programId: P }),
    initDexV2(P, { dex: dex.publicKey, admin: maker.publicKey, mint, decimals: 6 }),
  ], [dex]);
  m.dex = dex.publicKey.toBase58();
  m.vault = deriveDexVault(P, dex.publicKey)[0].toBase58();
  saveManifest(m);
}
const dex = new PublicKey(m.dex);
const vault = { dex, mint, vault: new PublicKey(m.vault!) };
const d = parseDex((await conn.getAccountInfo(dex))!.data as Buffer);
console.log(`dex ${dex.toBase58()} abi ${d.abi}, quote mint ${d.quoteMint.toBase58()}, vault ${d.vault.toBase58()}`);

if (!m.maker?.portfolio) {
  const pfl = Keypair.generate();
  await send(conn, maker, [
    SystemProgram.createAccount({ fromPubkey: maker.publicKey, newAccountPubkey: pfl.publicKey, lamports: await rent(conn, PORTFOLIO_SIZE), space: PORTFOLIO_SIZE, programId: P }),
    initPortfolio(P, { dex, portfolio: pfl.publicKey, owner: maker.publicKey }),
    depositCollateral(P, vault, { portfolio: pfl.publicKey, depositor: maker.publicKey, sourceToken: makerAta.address, amount: MAKER_COLLATERAL }),
  ], [pfl]);
  m.maker = { owner: maker.publicKey.toBase58(), portfolio: pfl.publicKey.toBase58() };
  saveManifest(m);
}
const makerPfl = parsePortfolio((await conn.getAccountInfo(new PublicKey(m.maker.portfolio!)))!.data as Buffer);
console.log(`maker portfolio ${m.maker.portfolio}, capital ${Number(makerPfl.capital) / 1e6} USDC`);

if (!m.markets[marketName]) {
  const index = process.argv[3] ? Number(process.argv[3]) : toIndex(settle(await binanceCloses(Date.now() / 1000 - 30 * 86400, undefined, ASSETS[MARKET_SETUP[marketName].asset].binance)));
  const params = solvolParams(encodeE6(index), maker.publicKey);
  const problem = marketParamsV2Problem(params);
  if (problem) throw new Error(`market parameters: ${problem}`);
  const mkt = Keypair.generate();
  await send(conn, maker, [
    SystemProgram.createAccount({ fromPubkey: maker.publicKey, newAccountPubkey: mkt.publicKey, lamports: await rent(conn, V2.sizes.market), space: V2.sizes.market, programId: P }),
    createMarketV2(P, { dex, market: mkt.publicKey, mint, oracleAuth: oracle.publicKey, params }),
  ], [mkt]);
  m.markets[marketName] = { market: mkt.publicKey.toBase58(), oracleAuth: oracle.publicKey.toBase58(), createdAt: new Date().toISOString() };
  saveManifest(m);
}
const mk = parseMarket((await conn.getAccountInfo(new PublicKey(m.markets[marketName]!.market)))!.data as Buffer);
console.log(`${marketName} market ${m.markets[marketName]!.market}: mark ${Number(mk.markPrice) / 1e6}, im ${mk.imBps}, mm ${mk.mmBps}, maxMove ${mk.maxMoveBps}, fee ${mk.tradeFeeBps}, funding cap ${mk.funding?.maxFund8hBps ?? 0} bps/8h, oracle ${mk.oracleAuth.toBase58()}`);
