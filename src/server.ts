import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { Keypair, PublicKey, Transaction, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { devnet, key, send, sendSigned } from "./chain.js";
import { checkTrade } from "./desk.js";
import { HttpError, asHttpError } from "./http-error.js";
import { startKeeper, type KeeperOptions, type KeeperState } from "./keeper.js";
import { MAKER_LIMIT, UNIT } from "./limits.js";
import { MARKET_SETUP, loadManifest, type MarketName } from "./manifest.js";
import { fillEntry, portfolioTotals, signedQty, unsettledPnl } from "./position.js";
import { ASSETS, binanceCloses, liveTicks } from "./prices.js";
import { faucetIxs, makerSigned, onboardIxs, tradeIxs, userAta, withdrawIxs, type Desk } from "./txs.js";
import { encodeE6 } from "./vol-index.js";
import { SIDE } from "../vendor/percolator/constants.js";
import { parseMarket, parsePortfolio, type Market, type Portfolio } from "../vendor/percolator/parsers.js";

const PORT = Number(process.env.PORT ?? 8787);
const DATA = path.resolve(process.env.DATA_DIR ?? "data");
const WEB = path.resolve("web/dist");
const FAUCET_AMOUNT = 1_000n * UNIT;
const FAUCET_GAP_MS = 10 * 60_000;
const TX_PER_HOUR = 30;
const PENDING_TTL_MS = 120_000;
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json", ".woff2": "font/woff2" };


type Account = { portfolio: string; deposited: string; withdrawn: string };
/**
 * One user trade the desk relayed, at the mark read right after it confirmed (the mark at build time if that read
 * fails). `before` is the owner's signed size on chain when the desk built it; older fills lack it.
 */
type Fill = { t: number; owner: string; market: MarketName; side: "long" | "short"; close: boolean; qty: number; price: number; before?: number; signature: string };
type Pending = {
  owner: string; kind: "onboard" | "trade" | "withdraw"; amount: bigint; portfolio: string; blockhash: string; lastValidBlockHeight: number; at: number;
  trade?: Omit<Fill, "t" | "owner" | "signature">;
};

process.on("unhandledRejection", (e) => console.error(`${new Date().toISOString()} unhandled: ${(e as Error)?.message ?? e}`));
const conn = await devnet();
const m = loadManifest();
const maker = key("maker");
const desk: Desk = {
  conn,
  percolator: new PublicKey(m.percolator),
  vault: { dex: new PublicKey(m.dex!), mint: new PublicKey(m.mint!), vault: new PublicKey(m.vault!) },
  maker,
  makerPortfolio: new PublicKey(m.maker!.portfolio!),
};
fs.mkdirSync(DATA, { recursive: true });

const markets: Partial<Record<MarketName, { key: PublicKey; state: () => KeeperState }>> = {};

/**
 * Starts the keeper of one market from the manifest. A market whose oracle key is missing or is not the market's oracle
 * authority, or whose price history cannot load, is logged and left out (it answers 404), so the other markets run.
 */
async function startMarket(name: MarketName, feed: () => Promise<Pick<KeeperOptions, "bootstrap" | "source">>) {
  const info = m.markets[name];
  if (!info) return;
  try {
    const oracle = key(MARKET_SETUP[name].oracleKey);
    if (oracle.publicKey.toBase58() !== info.oracleAuth) throw new Error(`key "${MARKET_SETUP[name].oracleKey}" is not the oracle authority ${info.oracleAuth}`);
    const market = new PublicKey(info.market);
    const state = await startKeeper({ name, conn, percolator: desk.percolator, market, makerPortfolio: desk.makerPortfolio, oracle, dataDir: DATA, ...(await feed()) });
    markets[name] = { key: market, state };
  } catch (e) {
    console.error(`${new Date().toISOString()} market ${name} not started: ${(e as Error)?.message ?? e}`);
  }
}

for (const name of ["live", "jup", "jto"] as const) {
  const asset = MARKET_SETUP[name].asset;
  await startMarket(name, async () => ({ bootstrap: () => binanceCloses(Date.now() / 1000 - 30 * 86400, undefined, ASSETS[asset].binance), source: liveTicks(asset) }));
}

const accountsFile = path.join(DATA, "accounts.json");
const accounts: Record<string, Account> = fs.existsSync(accountsFile) ? JSON.parse(fs.readFileSync(accountsFile, "utf8")) : {};
const fillsFile = path.join(DATA, "fills.jsonl");
const fills: Fill[] = (fs.existsSync(fillsFile) ? fs.readFileSync(fillsFile, "utf8").split("\n") : []).flatMap((l) => {
  try {
    return l ? [JSON.parse(l) as Fill] : [];
  } catch {
    console.error(`${new Date().toISOString()} fills.jsonl: skipped a bad line`);
    return [];
  }
});

/** Writes accounts.json through a temporary file and a rename, so a crash mid-write cannot leave a torn file. */
function saveAccounts() {
  fs.writeFileSync(`${accountsFile}.tmp`, JSON.stringify(accounts, null, 1));
  fs.renameSync(`${accountsFile}.tmp`, accountsFile);
}
const pending = new Map<string, Pending>();
const faucetAt = new Map<string, number>();
const txTimes = new Map<string, number[]>();

/** Counts one desk transaction for the owner and throws 429 above TX_PER_HOUR in the last hour. */
function rateLimit(owner: string): void {
  const now = Date.now();
  const times = (txTimes.get(owner) ?? []).filter((t) => now - t < 3_600_000);
  if (times.length >= TX_PER_HOUR) throw new HttpError(429, "rate limit");
  times.push(now);
  txTimes.set(owner, times);
}

let snapshot: { at: number; slot: bigint; markets: Map<string, Market>; maker: Portfolio } | undefined;
/** The current slot, every market and the maker portfolio, read at most once per 1.5 s. */
async function chain() {
  if (snapshot && Date.now() - snapshot.at < 1500) return snapshot;
  const keys = Object.values(markets).map((x) => x!.key);
  const { context, value } = await conn.getMultipleAccountsInfoAndContext([...keys, desk.makerPortfolio], "confirmed");
  const infos = value.slice(0, keys.length);
  const makerInfo = value[keys.length];
  const slot = context.slot;
  const ms = new Map(keys.map((k, i) => [k.toBase58(), parseMarket(infos[i]!.data as Buffer)]));
  snapshot = { at: Date.now(), slot: BigInt(slot), markets: ms, maker: parsePortfolio(makerInfo!.data as Buffer) };
  return snapshot;
}

/** The signed quantity of the portfolio's leg on the market, 0 when it has none. */
function legQty(p: Portfolio, market: PublicKey, mk: Market): bigint {
  const leg = p.legs.find((l) => l.market.equals(market));
  return leg ? signedQty(mk, leg) : 0n;
}

/** Throws 422 with the last program logs when the transaction would fail. The user signature is not checked. */
async function simulate(ixs: TransactionInstruction[]): Promise<void> {
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: maker.publicKey, recentBlockhash: blockhash }).add(...ixs);
  const r = await conn.simulateTransaction(new VersionedTransaction(tx.compileMessage()), { sigVerify: false, replaceRecentBlockhash: true });
  if (r.value.err) throw new HttpError(422, "the program would refuse this transaction", { logs: (r.value.logs ?? []).slice(-4) });
}

/** Builds the maker-signed transaction and remembers what it does until the user sends it. */
async function offer(p: Omit<Pending, "blockhash" | "lastValidBlockHeight" | "at">, ixs: TransactionInstruction[], extra: Keypair[] = []) {
  await simulate(ixs);
  const signed = await makerSigned(desk, ixs, extra);
  for (const [k, v] of pending) if (Date.now() - v.at > PENDING_TTL_MS) pending.delete(k);
  pending.set(signed.makerSig, { ...p, blockhash: signed.blockhash, lastValidBlockHeight: signed.lastValidBlockHeight, at: Date.now() });
  return { tx: signed.tx };
}

/** Parses a base58 public key or throws 400. */
function pk(s: unknown, what: string): PublicKey {
  try {
    return new PublicKey(String(s));
  } catch {
    throw new HttpError(400, `bad ${what}`);
  }
}

/** Parses a positive USDC or unit amount with 6 decimals or throws 400. */
function amount6(s: unknown): bigint {
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > 1e9) throw new HttpError(400, "bad amount");
  return BigInt(Math.round(n * 1e6));
}

/** The named market or 404. */
function marketOf(s: unknown) {
  const name = String(s ?? "live") as MarketName;
  const mk = Object.hasOwn(markets, name) ? markets[name] : undefined;
  if (!mk) throw new HttpError(404, "no such market");
  return { name, ...mk };
}

/** The owner's registered portfolio or 400. */
function portfolioOf(owner: PublicKey): PublicKey {
  const a = accounts[owner.toBase58()];
  if (!a) throw new HttpError(400, "no portfolio: deposit first");
  return new PublicKey(a.portfolio);
}

/** Market view for the app: index, mark, funding, open interest, parameters and history. */
async function marketView(q: URLSearchParams) {
  const mk = marketOf(q.get("m"));
  const s = mk.state();
  const c = await chain();
  const on = c.markets.get(mk.key.toBase58())!;
  const makerNet = legQty(c.maker, mk.key, on);
  const cap = on.funding?.maxFund8hBps ?? 0;
  const absNet = makerNet < 0n ? -makerNet : makerNet;
  const use = Number(absNet > MAKER_LIMIT ? MAKER_LIMIT : absNet) / Number(MAKER_LIMIT);
  const since = (s.priceTime ?? Date.now() / 1000) - (q.get("range") === "7d" ? 7 * 86400 : 86400);
  const step = q.get("range") === "7d" ? 10 : 1;
  return {
    name: mk.name, index: s.live, settled: s.settled, mark: Number(on.markPrice) / 1e6, price: s.price, priceTime: s.priceTime,
    lastClose: s.lastClose, error: s.error, oracleAgeSlots: Number(c.slot - on.lastOracleSlot),
    funding: { payer: makerNet < 0n ? "longs" : makerNet > 0n ? "shorts" : "none", bpsPer8h: cap * use },
    openInterest: Number(on.oiLong) / 1e6, makerNet: Number(makerNet) / 1e6, makerLimit: Number(MAKER_LIMIT) / 1e6,
    params: { imBps: Number(on.imBps), mmBps: Number(on.mmBps), maxMoveBps: Number(on.maxMoveBps), tradeFeeBps: Number(on.tradeFeeBps), maxFund8hBps: cap },
    history: s.history.filter((h, i) => h.t >= since && i % step === 0),
  };
}

/** The open positions and the totals of one portfolio at the chain snapshot. */
function portfolioView(p: Portfolio, c: Awaited<ReturnType<typeof chain>>) {
  const positions = [];
  let open = 0n;
  for (const [name, mk] of Object.entries(markets)) {
    const leg = p.legs.find((l) => l.market.equals(mk!.key) && l.side !== SIDE.FLAT);
    if (!leg) continue;
    const on = c.markets.get(mk!.key.toBase58())!;
    const qty = signedQty(on, leg);
    const unrealized = unsettledPnl(on, leg) + leg.posPnl;
    open += unrealized;
    const mark = Number(on.markPrice) / 1e6;
    positions.push({ market: name, side: leg.sideName, qty: Number(qty) / 1e6, mark, unrealized: Number(unrealized) / 1e6 });
  }
  return { positions, ...portfolioTotals(p, open) };
}

/**
 * Account view: test USDC, collateral, equity, PnL since the first deposit and the open positions. A position's entry
 * and PnL come from the owner's own fills when the fills add up to the size on chain, so they stay at the trader's entry
 * when the engine settles PnL into collateral. Otherwise (a fill missing from the record, an ADL) the entry is null and
 * the PnL is the chain's: the part the engine has not settled into collateral yet.
 */
async function accountView(q: URLSearchParams) {
  const owner = pk(q.get("owner"), "owner");
  const usdc = await conn.getTokenAccountBalance(userAta(desk, owner), "confirmed").then((b) => Number(b.value.uiAmount ?? 0)).catch(() => 0);
  const a = accounts[owner.toBase58()];
  if (!a) return { owner: owner.toBase58(), usdc, portfolio: null };
  const [info, c] = await Promise.all([conn.getAccountInfo(new PublicKey(a.portfolio), "confirmed"), chain()]);
  const p = parsePortfolio(info!.data as Buffer);
  const view = portfolioView(p, c);
  const { collateral, equity, free } = view;
  const mine = fills.filter((f) => f.owner === owner.toBase58());
  const positions = view.positions.map((x) => {
    const entry = fillEntry(x.qty, mine.filter((f) => f.market === x.market), Date.now() / 1000);
    return { ...x, entry, unrealized: entry === null ? x.unrealized : x.qty * (x.mark - entry) };
  });
  return {
    owner: owner.toBase58(), usdc,
    portfolio: {
      address: a.portfolio, capital: Number(collateral) / 1e6, equity: Number(equity) / 1e6, free: Number(free) / 1e6,
      initialMargin: Number(p.totalIm) / 1e6, maintenanceMargin: Number(p.totalMm) / 1e6,
      pnl: Number(equity - BigInt(a.deposited) + BigInt(a.withdrawn)) / 1e6, positions,
    },
  };
}

let board: { at: number; rows: { owner: string; pnl: number; roi: number; equity: number; positions: { market: string; side: string; qty: number }[] }[] } | undefined;
/** A wallet with no open position shows on the leaderboard only when its PnL is at least this many USDC either way. */
const BOARD_MIN_PNL = 1;

/**
 * Every wallet with a deposit that trades now (an open position) or did (|PnL| of at least BOARD_MIN_PNL), ranked by
 * PnL (equity plus withdrawals minus deposits), read at most once per 15 s. Wallets that only deposited, or made one
 * small round trip and left, stay off it.
 */
async function leaderboard() {
  if (board && Date.now() - board.at < 15_000) return board.rows;
  const entries = Object.entries(accounts).filter(([, a]) => BigInt(a.deposited) > 0n);
  const c = await chain();
  const rows: NonNullable<typeof board>["rows"] = [];
  for (let i = 0; i < entries.length; i += 100) {
    const batch = entries.slice(i, i + 100);
    const infos = await conn.getMultipleAccountsInfo(batch.map(([, a]) => new PublicKey(a.portfolio)), "confirmed");
    batch.forEach(([owner, a], j) => {
      if (!infos[j]) return;
      const v = portfolioView(parsePortfolio(infos[j]!.data as Buffer), c);
      const deposited = Number(a.deposited) / 1e6;
      const pnl = Number(v.equity) / 1e6 + Number(a.withdrawn) / 1e6 - deposited;
      rows.push({ owner, pnl, roi: pnl / deposited, equity: Number(v.equity) / 1e6, positions: v.positions.map((x) => ({ market: x.market, side: x.side, qty: x.qty })) });
    });
  }
  const active = rows.filter((r) => r.positions.length > 0 || Math.abs(r.pnl) >= BOARD_MIN_PNL);
  active.sort((x, y) => y.pnl - x.pnl);
  board = { at: Date.now(), rows: active.slice(0, 50) };
  return board.rows;
}

/** Mints 1,000 test USDC to the owner, at most once per FAUCET_GAP_MS. */
async function faucet(b: Record<string, unknown>) {
  const owner = pk(b.owner, "owner");
  const last = faucetAt.get(owner.toBase58()) ?? 0;
  if (Date.now() - last < FAUCET_GAP_MS) throw new HttpError(429, "faucet: wait", { next: new Date(last + FAUCET_GAP_MS).toISOString() });
  faucetAt.set(owner.toBase58(), Date.now());
  return { signature: await send(conn, maker, faucetIxs(desk, owner, FAUCET_AMOUNT), [], 200_000), amount: Number(FAUCET_AMOUNT) / 1e6 };
}

/** The deposit transaction; it also creates the portfolio the first time. */
async function onboard(b: Record<string, unknown>) {
  const owner = pk(b.owner, "owner");
  const amount = amount6(b.amount);
  rateLimit(owner.toBase58());
  const existing = accounts[owner.toBase58()]?.portfolio;
  const o = await onboardIxs(desk, owner, amount, existing ? new PublicKey(existing) : undefined);
  return offer({ owner: owner.toBase58(), kind: "onboard", amount, portfolio: o.portfolio.toBase58() }, o.ixs, o.signers);
}

/** The maker-checked trade transaction. */
async function tradeTx(b: Record<string, unknown>) {
  const owner = pk(b.owner, "owner");
  const mk = marketOf(b.m);
  const side = b.side;
  if (side !== "long" && side !== "short") throw new HttpError(400, "bad side");
  const close = b.close === true;
  const qty = amount6(b.qty);
  const portfolio = portfolioOf(owner);
  const [info, c] = await Promise.all([conn.getAccountInfo(portfolio, "confirmed"), chain()]);
  const on = c.markets.get(mk.key.toBase58())!;
  const userQty = legQty(parsePortfolio(info!.data as Buffer), mk.key, on);
  const sign = side === "long" ? 1n : -1n;
  if (close && (userQty * sign <= 0n || qty > userQty * sign)) throw new HttpError(409, "nothing to close on that side");
  if (!close && userQty * sign < 0n) throw new HttpError(409, `close the ${side === "long" ? "short" : "long"} first`);
  const check = checkTrade({
    qty: close ? -sign * qty : sign * qty, makerNet: legQty(c.maker, mk.key, on), markAgeSlots: c.slot - on.lastOracleSlot,
    feedAgeS: (Date.now() - (mk.state().tickAt ?? 0)) / 1000, mark: on.markPrice, target: encodeE6(mk.state().live), maxMoveBps: on.maxMoveBps,
  });
  if (!check.ok) throw new HttpError(409, check.reason, check.max === undefined ? {} : { max: Number(check.max) / 1e6 });
  rateLimit(owner.toBase58());
  const trade = { market: mk.name, side, close, qty: Number(qty) / 1e6, price: Number(on.markPrice) / 1e6, before: Number(userQty) / 1e6 } as const;
  return offer({ owner: owner.toBase58(), kind: "trade", amount: 0n, portfolio: portfolio.toBase58(), trade }, await tradeIxs(desk, { market: mk.key, owner, portfolio, side, close, qty }));
}

/** The withdraw transaction. */
async function withdrawTx(b: Record<string, unknown>) {
  const owner = pk(b.owner, "owner");
  const amount = amount6(b.amount);
  const portfolio = portfolioOf(owner);
  rateLimit(owner.toBase58());
  return offer({ owner: owner.toBase58(), kind: "withdraw", amount, portfolio: portfolio.toBase58() }, await withdrawIxs(desk, owner, portfolio, amount));
}

/**
 * Sends a transaction the desk built and the user signed, then records its effect. The pending entry is claimed before
 * the send, so a second relay of the same transaction gets 400 and the effect is recorded at most once; a send that
 * fails gives the entry back for a retry, except an expired one (409), which can never land. sendSigned sends again
 * while a lagging RPC node does not know the blockhash, and answers 409 when the blockhash expired. When the
 * confirmation itself fails, the signature status decides: a confirmed transaction is recorded, an unknown one is not.
 * A fill joins the record as soon as the trade confirms, so an account read does not see the chain ahead of the record
 * while the mark is read. It then takes the mark read right after the confirmation (the build mark if that read
 * fails) before it is written to fills.jsonl.
 */
async function relay(b: Record<string, unknown>) {
  const raw = Buffer.from(String(b.tx ?? ""), "base64");
  const tx = Transaction.from(raw);
  const makerSig = tx.signatures.find((s) => s.publicKey.equals(maker.publicKey))?.signature?.toString("base64");
  const p = makerSig ? pending.get(makerSig) : undefined;
  if (!p || !tx.feePayer?.equals(maker.publicKey)) throw new HttpError(400, "unknown transaction");
  if (!tx.verifySignatures()) throw new HttpError(400, "missing or bad signature");
  pending.delete(makerSig!);
  const signature = await sendSigned(conn, raw, p.lastValidBlockHeight).catch((e: unknown) => {
    if (!(e instanceof HttpError && e.status === 409)) pending.set(makerSig!, p);
    throw e;
  });
  const err = await conn
    .confirmTransaction({ signature, blockhash: p.blockhash, lastValidBlockHeight: p.lastValidBlockHeight }, "confirmed")
    .then((r) => r.value.err)
    .catch(async (e: unknown) => {
      const s = (await conn.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
      if (!s || !s.confirmationStatus || s.confirmationStatus === "processed") throw e;
      return s.err;
    });
  if (err) throw new HttpError(422, "transaction failed", { signature });
  const a = (accounts[p.owner] ??= { portfolio: p.portfolio, deposited: "0", withdrawn: "0" });
  if (p.kind === "onboard") a.deposited = (BigInt(a.deposited) + p.amount).toString();
  if (p.kind === "withdraw") a.withdrawn = (BigInt(a.withdrawn) + p.amount).toString();
  if (p.kind !== "trade") saveAccounts();
  snapshot = undefined;
  board = undefined;
  if (p.trade) {
    const f: Fill = { t: Math.round(Date.now() / 1000), owner: p.owner, ...p.trade, signature };
    fills.push(f);
    const key = markets[p.trade.market]?.key.toBase58();
    const mark = await chain().then((c) => (key ? c.markets.get(key)?.markPrice : undefined)).catch(() => undefined);
    if (mark !== undefined) f.price = Number(mark) / 1e6;
    fs.appendFileSync(fillsFile, JSON.stringify(f) + "\n");
  }
  return { signature };
}

/** Reads a JSON body of at most 64 KB. */
async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 65_536) throw new HttpError(413, "body too large");
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new HttpError(400, "bad json");
  }
}

/** Serves the built web app; unknown paths get index.html. */
function serveStatic(pathname: string, res: http.ServerResponse): void {
  let file = path.join(WEB, decodeURIComponent(pathname));
  if (!file.startsWith(WEB)) return void res.writeHead(403).end();
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(WEB, "index.html");
  if (!fs.existsSync(file)) return void res.writeHead(404, { "content-type": "text/plain" }).end("web app not built");
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}

const routes: Record<string, (q: URLSearchParams, req: http.IncomingMessage) => Promise<unknown>> = {
  "GET /api/market": (q) => marketView(q),
  "GET /api/closes": async (q) => marketOf(q.get("m")).state().closes,
  "GET /api/account": (q) => accountView(q),
  "GET /api/fills": async (q) => {
    const name = marketOf(q.get("m")).name;
    return fills.filter((f) => f.market === name).slice(-200);
  },
  "GET /api/leaderboard": () => leaderboard(),
  "POST /api/faucet": async (_q, req) => faucet(await readBody(req)),
  "POST /api/tx/onboard": async (_q, req) => onboard(await readBody(req)),
  "POST /api/tx/trade": async (_q, req) => tradeTx(await readBody(req)),
  "POST /api/tx/withdraw": async (_q, req) => withdrawTx(await readBody(req)),
  "POST /api/send": async (_q, req) => relay(await readBody(req)),
};

http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const route = routes[`${req.method} ${url.pathname}`];
  if (!route) return serveStatic(url.pathname, res);
  try {
    const body = await route(url.searchParams, req);
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  } catch (e) {
    const err = asHttpError(e);
    if (err.status >= 500) console.error(`${new Date().toISOString()} ${req.method} ${url.pathname} ${err.status}: ${String((e as Error)?.message ?? e).slice(0, 300)}`);
    res.writeHead(err.status, { "content-type": "application/json" }).end(JSON.stringify({ error: err.message, ...err.extra }));
  }
}).listen(PORT, () => console.log(`solvol server on http://localhost:${PORT}`));
