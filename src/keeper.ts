import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import fs from "node:fs";
import path from "node:path";
import { push } from "./chain.js";
import { MAKER_LIMIT } from "./limits.js";
import { nextPrice, shouldPush } from "./oracle.js";
import { makerFunding, signedQty } from "./position.js";
import { encodeE6, liveVariance, settle, toIndex, type Close } from "./vol-index.js";
import { oracleFundingCapE6 } from "../vendor/percolator/abi.js";
import { updateOracle } from "../vendor/percolator/instructions.js";
import { parseMarket, parsePortfolio } from "../vendor/percolator/parsers.js";

const HISTORY_GAP_S = 60;
const HISTORY_KEEP_S = 7 * 86400;
const TICK_MS = 2000;
const PUSH_WAIT_MS = 6000;

/** One price observation: the price and the time it stands for (real time live, past time in a replay). */
export type Tick = { price: number; nowS: number };
export type HistoryPoint = { t: number; slot: number; index: number; mark: number; fundingE6: number; fundingSign: 0 | 1 };

/** What the server shows about one market. */
export type KeeperState = {
  name: string;
  settled: number;
  live: number;
  price?: number;
  priceTime?: number;
  lastClose: Close;
  mark?: number;
  lastPushSlot?: number;
  /** Wall-clock ms of the last price read that worked. The keeper re-stamps a frozen index, so trades check this age. */
  tickAt?: number;
  error?: string;
  history: HistoryPoint[];
  closes: Close[];
};

export type KeeperOptions = {
  name: string;
  conn: Connection;
  percolator: PublicKey;
  market: PublicKey;
  makerPortfolio: PublicKey;
  oracle: Keypair;
  dataDir: string;
  bootstrap: () => Promise<Close[]>;
  source: () => Promise<Tick>;
};

/** Reads a JSON file, or returns undefined when it does not exist. */
function readJson<T>(file: string): T | undefined {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as T) : undefined;
}

/**
 * Starts the push loop for one market and returns a getter for its state. Each tick reads a price, rolls the hourly
 * close when an hour has ended, computes the live index and moves the mark toward it by one clamped step with the
 * maker-inventory funding when the mark moves MIN_PUSH_MOVE_E6 or more. The oracle is re-stamped when it is RESTAMP_SLOTS
 * old even if the index did not change.
 */
export async function startKeeper(o: KeeperOptions): Promise<() => KeeperState> {
  fs.mkdirSync(o.dataDir, { recursive: true });
  const closesFile = path.join(o.dataDir, `closes-${o.name}.json`);
  const historyFile = path.join(o.dataDir, `history-${o.name}.jsonl`);
  const closes = readJson<Close[]>(closesFile) ?? (await o.bootstrap());
  fs.writeFileSync(closesFile, JSON.stringify(closes));
  const history: HistoryPoint[] = fs.existsSync(historyFile)
    ? fs.readFileSync(historyFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as HistoryPoint)
    : [];
  let v = settle(closes);
  let pushWait = 0;
  const state: KeeperState = { name: o.name, settled: toIndex(v), live: toIndex(v), lastClose: closes[closes.length - 1], history, closes };

  /** Rolls the hourly close when an hour has ended and recomputes the live index from the new price. */
  function observe({ price, nowS }: Tick): void {
    state.price = price;
    state.priceTime = nowS;
    const last = closes[closes.length - 1];
    if (nowS >= last.t + 3600) {
      const hours = Math.floor((nowS - last.t) / 3600);
      const close = { t: last.t + hours * 3600, c: price };
      v = liveVariance(v, last.c, close.c, hours);
      closes.push(close);
      fs.writeFileSync(closesFile, JSON.stringify(closes));
      state.settled = toIndex(v);
      state.lastClose = close;
    }
    const lc = closes[closes.length - 1];
    state.live = toIndex(liveVariance(v, lc.c, price, Math.max((nowS - lc.t) / 3600, 1e-6)));
  }

  /** Starts the index again from the bootstrap closes. A replay does this when its past time goes back. */
  async function reset(): Promise<void> {
    closes.splice(0, closes.length, ...(await o.bootstrap()));
    fs.writeFileSync(closesFile, JSON.stringify(closes));
    history.length = 0;
    fs.writeFileSync(historyFile, "");
    v = settle(closes);
    state.settled = toIndex(v);
    state.lastClose = closes[closes.length - 1];
  }

  /** One push cycle. A failed price read keeps the last live index, so the oracle is still re-stamped. */
  async function tick(): Promise<void> {
    const t = await o.source().catch((e: Error) => {
      state.error = e.message.slice(0, 200);
      return undefined;
    });
    if (t && t.nowS < closes[closes.length - 1].t) await reset();
    if (t) {
      observe(t);
      state.tickAt = Date.now();
    }
    const nowS = t?.nowS ?? Date.now() / 1000;

    const { context, value: [mInfo, pInfo] } = await o.conn.getMultipleAccountsInfoAndContext([o.market, o.makerPortfolio], "confirmed");
    const slotN = context.slot;
    const m = parseMarket(mInfo!.data as Buffer);
    if (Date.now() < pushWait && m.lastOracleSlot < BigInt(state.lastPushSlot ?? 0)) return;
    state.mark = Number(m.markPrice) / 1e6;
    const slot = BigInt(slotN);
    const dt = slot - m.lastOracleSlot;
    if (dt <= 0n) return;
    const target = encodeE6(state.live);
    const empty = m.oiLong === 0n && m.oiShort === 0n;
    const next = nextPrice(m.markPrice, target, m.maxMoveBps, dt, empty);
    if (!shouldPush(m.markPrice, next, dt)) return;
    const leg = parsePortfolio(pInfo!.data as Buffer).legs.find((l) => l.market.equals(o.market));
    const makerNet = leg ? signedQty(m, leg) : 0n;
    const f = makerFunding(makerNet, MAKER_LIMIT, empty ? 0n : oracleFundingCapE6(m, next, slot));
    await push(o.conn, o.oracle, [updateOracle(o.percolator, { market: o.market, oracleAuth: o.oracle.publicKey, price: next, fundingSign: f.sign, fundingE6: f.e6 })]);
    pushWait = Date.now() + PUSH_WAIT_MS;
    state.mark = Number(next) / 1e6;
    state.lastPushSlot = slotN;
    const prev = history[history.length - 1];
    if (!prev || nowS - prev.t >= HISTORY_GAP_S) {
      const point: HistoryPoint = { t: Math.round(nowS), slot: slotN, index: state.live, mark: state.mark, fundingE6: Number(f.e6), fundingSign: f.sign };
      history.push(point);
      while (history.length && history[0].t < nowS - HISTORY_KEEP_S) history.shift();
      fs.appendFileSync(historyFile, JSON.stringify(point) + "\n");
    }
  }

  const loop = async (): Promise<void> => {
    try {
      state.error = undefined;
      await tick();
    } catch (e) {
      state.error = (e as Error).message.slice(0, 200);
    }
    setTimeout(loop, TICK_MS);
  };
  void loop();
  return () => state;
}
