import { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import { settledPath } from "../../src/vol-index";
import { AccountPanel } from "./AccountPanel";
import { api, ApiError, type AccountView, type Close, type MarketView } from "./api";
import { band, explorer, fmt2, fmtUsd, fmtVol } from "./format";
import { Hedge } from "./Hedge";
import { Seismograph } from "./Seismograph";
import { TradePanel } from "./TradePanel";

type Toast = { text: string; sig?: string };
const BANDS = [
  { name: "Quake", range: "120+" },
  { name: "Shaky", range: "80–120" },
  { name: "Normal", range: "50–80" },
  { name: "Calm", range: "under 50" },
] as const;

/** Turns a server refusal or a wallet error into one plain sentence. */
function explain(e: unknown): string {
  if (e instanceof ApiError) {
    const max = e.extra.max as number | undefined;
    if (e.message === "maker limit") return `The maker can take only ${fmt2(max ?? 0)} more units on this side right now.`;
    if (e.message === "size") return `A trade must be between 0.1 and ${fmt2(max ?? 100)} units.`;
    if (e.message === "stale index") return "The index is moving to its new value. Try again in a few seconds.";
    if (e.message === "rate limit") return "Too many transactions from this wallet in the last hour. Try again later.";
    if (e.message === "faucet: wait") return `You can get more test USDC at ${new Date(String(e.extra.next)).toLocaleTimeString()}.`;
    if (e.message.startsWith("the program would refuse")) return "The engine would refuse this. The usual cause is not enough free collateral.";
    return e.message;
  }
  const msg = (e as Error)?.message ?? String(e);
  if (/reject|cancel|denied/i.test(msg)) return "You cancelled the signature.";
  return msg.slice(0, 160);
}

/** Base64 to bytes and back, without Node's Buffer. */
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(""));

/** The SolVol Trade app: the live index trace, the account and trade panels, and the LP hedge. */
export function App() {
  const { publicKey, signTransaction } = useWallet();
  const owner = publicKey?.toBase58() ?? null;
  const [range, setRange] = useState<"24h" | "7d">("24h");
  const [market, setMarket] = useState<MarketView | null>(null);
  const [closes, setCloses] = useState<Close[]>([]);
  const [account, setAccount] = useState<AccountView | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [side, setSide] = useState<"long" | "short">("long");
  const [notional, setNotional] = useState("500");

  const loadMarket = useCallback(async () => {
    try {
      setMarket(await api<MarketView>(`/api/market?m=live&range=${range}`));
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [range]);
  const loadAccount = useCallback(async () => {
    if (!owner) return setAccount(null);
    setAccount(await api<AccountView>(`/api/account?owner=${owner}`).catch(() => null));
  }, [owner]);

  useEffect(() => {
    void loadMarket();
    const id = setInterval(loadMarket, 3000);
    return () => clearInterval(id);
  }, [loadMarket]);
  useEffect(() => {
    const load = () => api<Close[]>("/api/closes?m=live").then(setCloses).catch(() => undefined);
    void load();
    const id = setInterval(load, 300_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    void loadAccount();
    const id = setInterval(loadAccount, 5000);
    return () => clearInterval(id);
  }, [loadAccount]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.sig ? 9000 : 6000);
    return () => clearTimeout(id);
  }, [toast]);

  /** Builds a desk transaction, asks the wallet to sign it, relays it and refreshes the account. */
  const run = useCallback(
    async (label: string, path: string, body: Record<string, unknown>, done: string) => {
      if (!owner || !signTransaction) return;
      setBusy(label);
      try {
        const { tx } = await api<{ tx: string }>(path, { owner, ...body });
        const signed = await signTransaction(Transaction.from(fromB64(tx)));
        const { signature } = await api<{ signature: string }>("/api/send", { tx: toB64(signed.serialize()) });
        setToast({ text: done, sig: signature });
        await Promise.all([loadAccount(), loadMarket()]);
      } catch (e) {
        setToast({ text: explain(e) });
      } finally {
        setBusy(null);
      }
    },
    [owner, signTransaction, loadAccount, loadMarket],
  );

  const faucet = async () => {
    if (!owner) return;
    setBusy("faucet");
    try {
      const r = await api<{ signature: string; amount: number }>("/api/faucet", { owner });
      setToast({ text: `${fmtUsd(r.amount)} test USDC sent to your wallet.`, sig: r.signature });
      await loadAccount();
    } catch (e) {
      setToast({ text: explain(e) });
    } finally {
      setBusy(null);
    }
  };

  const now = market?.priceTime ?? Date.now() / 1000;
  const live = market?.index ?? 0;
  const dayAgo = useMemo(() => {
    if (closes.length < 50) return null;
    const p = settledPath(closes).filter((x) => x.t <= now - 86400);
    return p.length ? p[p.length - 1].index : null;
  }, [closes, now]);
  const current = band(live);

  return (
    <>
      <header className="top">
        <div className="brand">
          <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true"><path d="M3 17h6l3-9 4 16 4-12 2 5h7" fill="none" stroke="var(--red)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" /></svg>
          SolVol Trade
        </div>
        <div className="spacer" />
        {offline && <span className="chip warn">Server offline</span>}
        <span className="chip">Solana devnet</span>
      </header>

      <main>
        <section aria-labelledby="index-h">
          <div className="reading">
            <div>
              <div className="unit"><strong id="index-h">SOL-VOL</strong>How much SOL moves, as yearly volatility</div>
              <h1 className={market ? "" : "skeleton"} aria-live="polite">{market ? fmtVol(live) : "00.0"}</h1>
            </div>
            <div className="scale" aria-label={`Level: ${current}`}>
              {BANDS.map((b) => (
                <div key={b.name} className={`band ${b.name === current ? "on" : ""}`}>
                  <i aria-hidden="true" />
                  <span>{b.name}</span>
                  <span className="num">{b.range}</span>
                </div>
              ))}
            </div>
            <div className="unit" style={{ marginLeft: "auto", textAlign: "right" }}>
              <div className="switch" role="group" aria-label="Chart range">
                {(["24h", "7d"] as const).map((r) => (
                  <button key={r} aria-pressed={range === r} onClick={() => setRange(r)}>{r}</button>
                ))}
              </div>
              {dayAgo !== null && market && (
                <div style={{ marginTop: 10 }}>
                  <span className={`num ${live >= dayAgo ? "red" : "calm"}`}>{live >= dayAgo ? "+" : "−"}{fmtVol(Math.abs(live - dayAgo))}</span> in 24 h
                </div>
              )}
            </div>
          </div>

          {market && closes.length > 26 ? (
            <Seismograph closes={closes} history={market.history} live={live} price={market.price} range={range} now={now} />
          ) : (
            <div className="drum skeleton" style={{ height: 340, marginTop: 28 }} aria-hidden="true" />
          )}
          <div className="drum-caption">
            <span><span className="red">Red line</span>: SOL-VOL. Bars: how far SOL moved each hour. The red bar is the hour now.</span>
            {market?.error && <span className="warn">Price feed: {market.error}</span>}
          </div>

          <dl className="readouts">
            <div><dt>SOL price (Pyth)</dt><dd>{market?.price ? `$${fmt2(market.price)}` : "…"}</dd></div>
            <div><dt>Perp mark</dt><dd>{market ? fmtVol(market.mark) : "…"}</dd></div>
            <div><dt>Settled at last hour</dt><dd>{market ? fmtVol(market.settled) : "…"}</dd></div>
            <div><dt>Open interest</dt><dd>{market ? `${fmt2(market.openInterest)} units` : "…"}</dd></div>
          </dl>
        </section>

        <aside>
          <AccountPanel
            account={account}
            busy={busy}
            onFaucet={faucet}
            onDeposit={(amount) => run("deposit", "/api/tx/onboard", { amount }, `Deposited ${fmtUsd(amount)} USDC as collateral.`)}
            onWithdraw={(amount) => run("withdraw", "/api/tx/withdraw", { amount }, `Withdrew ${fmtUsd(amount)} USDC to your wallet.`)}
          />
          <TradePanel
            market={market}
            account={account}
            connected={!!owner}
            busy={busy}
            side={side}
            notional={notional}
            setSide={setSide}
            setNotional={setNotional}
            onOpen={(s, qty) => run("trade", "/api/tx/trade", { m: "live", side: s, close: false, qty }, `Opened ${fmt2(qty)} units ${s} VOL.`)}
            onClose={(s, qty) => run("close", "/api/tx/trade", { m: "live", side: s, close: true, qty }, `Closed ${fmt2(qty)} units.`)}
          />
        </aside>

        <div className="below">
          <section aria-labelledby="how-h">
            <h2 id="how-h">How it works</h2>
            <p>SOL-VOL measures how much SOL has moved, as a yearly volatility in points. 60 means SOL moves like an asset with 60% yearly volatility. The index rises when SOL makes big hourly moves in either direction, and falls when SOL is quiet.</p>
            <div className="formula">
              v ← λ·v + (1 − λ)·r², r = ln(close / previous close), λ = 2^(−1/24)<br />
              SOL-VOL = 100 × √(8760 × v)
            </div>
            <p>Prices come from the Pyth SOL/USD feed on Solana. Between hourly closes the index moves with the live price, with no jump at the hour. The perp runs on Toly's percolator-lean engine. A maker desk takes the other side of each trade, and funding pays it to hold the side users crowd into. Check the hourly closes yourself: <a href="/api/closes?m=live">/api/closes</a>.</p>
          </section>
          <Hedge
            index={live || 60}
            mark={market?.mark || live || 60}
            imBps={market?.params.imBps ?? 3500}
            onUse={(n) => {
              setSide("long");
              setNotional(String(n));
              document.getElementById("trade-h")?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}
          />
        </div>
      </main>

      {toast && (
        <div className="toast" role="status">
          {toast.text} {toast.sig && <a href={explorer(toast.sig)} target="_blank" rel="noreferrer">View on explorer</a>}
        </div>
      )}
    </>
  );
}
