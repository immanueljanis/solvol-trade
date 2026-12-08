import { Connection, PublicKey } from "@solana/web3.js";
import type { Close } from "./vol-index.js";

export const SOL_USD_FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
export const PYTH_SOL_USD = new PublicKey("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
const PYTH_RECEIVER = new PublicKey("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
export const MAINNET_RPC_URL = process.env.MAINNET_RPC_URL ?? "https://api.mainnet-beta.solana.com";
export const MAX_PRICE_AGE_S = 120;
const MAX_CONF_RATIO = 0.01;
const BINANCE_KLINES = "https://data-api.binance.vision/api/v3/klines";
const BINANCE_TICKER = "https://data-api.binance.vision/api/v3/ticker/price";
const HOUR_MS = 3_600_000;

export type PythPrice = { price: number; conf: number; publishTime: number };
export type PythFeed = { account: PublicKey; feedId: string };
export type Asset = "SOL" | "BTC" | "JUP";

/**
 * The price sources of each asset. A Pyth push account on mainnet is used only where its feed is kept fresh: on
 * 2026-12-08 SOL/USD was 15 s old and JUP/USD 40 s old, but BTC/USD was 1.6 h old, so BTC reads the Binance ticker.
 * Hourly closes come from Binance for every asset.
 */
export const ASSETS: Record<Asset, { binance: string; pyth?: PythFeed }> = {
  SOL: { binance: "SOLUSDT", pyth: { account: PYTH_SOL_USD, feedId: SOL_USD_FEED_ID } },
  BTC: { binance: "BTCUSDT" },
  JUP: { binance: "JUPUSDT", pyth: { account: new PublicKey("7dbob1psH1iZBS7qPsm3Kwbf5DzSXK8Jyg31CTgTnxH5"), feedId: "0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996" } },
};

/** Decodes a Pyth receiver PriceUpdateV2 account body. Only full verification and the expected feed pass. */
export function decodePriceUpdate(data: Buffer, feedId = SOL_USD_FEED_ID): PythPrice {
  if (data[40] !== 1) throw new Error("pyth: price update is not fully verified");
  if (data.subarray(41, 73).toString("hex") !== feedId) throw new Error("pyth: account is not the expected feed");
  const scale = 10 ** data.readInt32LE(89);
  return {
    price: Number(data.readBigInt64LE(73)) * scale,
    conf: Number(data.readBigUInt64LE(81)) * scale,
    publishTime: Number(data.readBigInt64LE(93)),
  };
}

/** Reads a live Pyth price on Solana mainnet (read only). Throws when it is stale or its confidence is wider than 1%. */
export async function pythPrice(conn: Connection, feed: PythFeed = ASSETS.SOL.pyth!, nowS = Date.now() / 1000): Promise<PythPrice> {
  const acc = await conn.getAccountInfo(feed.account);
  if (!acc || !acc.owner.equals(PYTH_RECEIVER)) throw new Error("pyth: price account is missing or has the wrong owner");
  const p = decodePriceUpdate(acc.data, feed.feedId);
  if (nowS - p.publishTime > MAX_PRICE_AGE_S) throw new Error(`pyth: stale price, published ${Math.round(nowS - p.publishTime)} s ago`);
  if (p.conf > p.price * MAX_CONF_RATIO) throw new Error(`pyth: confidence ${p.conf} is wider than 1% of ${p.price}`);
  return p;
}

/** Hourly closes of a Binance spot symbol (SOLUSDT by default) from public market data in time order. Only hours that ended at or before toS. */
export async function binanceCloses(fromS: number, toS = Date.now() / 1000, symbol = "SOLUSDT"): Promise<Close[]> {
  const out: Close[] = [];
  for (let start = Math.floor(fromS) * 1000; start < toS * 1000; ) {
    const res = await fetch(`${BINANCE_KLINES}?symbol=${symbol}&interval=1h&limit=1000&startTime=${start}`);
    if (!res.ok) throw new Error(`binance: HTTP ${res.status}`);
    const rows = (await res.json()) as [number, string, string, string, string, ...unknown[]][];
    if (rows.length === 0) break;
    for (const [openMs, , , , close] of rows) {
      const end = (openMs + HOUR_MS) / 1000;
      if (end <= toS) out.push({ t: end, c: Number(close) });
    }
    start = rows[rows.length - 1][0] + HOUR_MS;
  }
  return out;
}

/** The live tick source for the keeper: the asset's Pyth price on mainnet, or its Binance ticker when it has no fresh Pyth feed. */
export function liveTicks(asset: Asset, mainnet = new Connection(MAINNET_RPC_URL, "confirmed")): () => Promise<{ price: number; nowS: number }> {
  const { pyth, binance } = ASSETS[asset];
  return async () => {
    const nowS = Date.now() / 1000;
    if (pyth) return { price: (await pythPrice(mainnet, pyth, nowS)).price, nowS };
    const res = await fetch(`${BINANCE_TICKER}?symbol=${binance}`);
    if (!res.ok) throw new Error(`binance: HTTP ${res.status}`);
    return { price: Number(((await res.json()) as { price: string }).price), nowS };
  };
}
