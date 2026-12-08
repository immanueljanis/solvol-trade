import { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { Transaction } from "@solana/web3.js";
import { AccountPanel } from "./AccountPanel";
import { api, ApiError, type AccountView, type Close, type Fill, type MarketView, type Position } from "./api";
import { Bottom } from "./Bottom";
import { dayAgoIndex } from "./chart-data";
import { band, explorer, fmt2, fmtUsd, fmtVol } from "./format";
import { IndexChart, type ChartPosition, type Range } from "./IndexChart";
import { Logo } from "./Logo";
import { isMk, MARKETS, type Mk } from "./markets";
import { liquidationIndex, TradePanel } from "./TradePanel";

type Toast = { text: string; sig?: string };

const replayFmt = new Intl.DateTimeFormat([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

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

/** Header wallet control: a menu of the installed wallets, or how to get one; the short address when connected. */
function WalletButton({ open, setOpen }: { open: boolean; setOpen: (o: boolean) => void }) {
  const { wallets, select, publicKey, disconnect, connecting } = useWallet();
  const installed = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !(e.target as Element).closest(".wallet") && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, setOpen]);

  if (publicKey) {
    const s = publicKey.toBase58();
    return <button className="btn sm ghost" onClick={() => void disconnect()} title="Disconnect this wallet">{s.slice(0, 4)}…{s.slice(-4)} · Disconnect</button>;
  }
  return (
    <div className="wallet">
      <button className="btn sm primary" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)} disabled={connecting}>
        {connecting ? "Connecting…" : "Connect wallet"}
      </button>
      {open && (
        <div className="menu" role="menu">
          {installed.length ? (
            installed.map((w) => (
              <button key={w.adapter.name} role="menuitem" onClick={() => { select(w.adapter.name); setOpen(false); }}>
                <img src={w.adapter.icon} alt="" /> {w.adapter.name}
              </button>
            ))
          ) : (
            <p>No Solana wallet found in this browser. Install Phantom or Solflare, switch it to devnet, then reload.</p>
          )}
          <p>You need no devnet SOL. The desk pays every fee.</p>
        </div>
      )}
    </div>
  );
}

/** The SolVol Trade terminal: market bar, index chart, tape, order form, account and positions. */
export function App() {
  const { publicKey, signTransaction } = useWallet();
  const owner = publicKey?.toBase58() ?? null;
  const [mk, setMk] = useState<Mk>(() => {
    const m = new URLSearchParams(location.search).get("m");
    return isMk(m) ? m : "live";
  });
  const [range, setRange] = useState<Range>("7d");
  const [market, setMarket] = useState<MarketView | null>(null);
  const [closes, setCloses] = useState<Close[]>([]);
  const [account, setAccount] = useState<AccountView | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [side, setSide] = useState<"long" | "short">("long");
  const [notional, setNotional] = useState("500");
  const [walletMenu, setWalletMenu] = useState(false);
  const [fills, setFills] = useState<Fill[]>([]);
  const { ticker, asset } = MARKETS[mk];

  const loadMarket = useCallback(async () => {
    try {
      const next = await api<MarketView>(`/api/market?m=${mk}`);
      setMarket((prev) => {
        if (prev?.name === "replay" && next.name === "replay" && (next.priceTime ?? 0) < (prev.priceTime ?? 0)) setToast({ text: "Replay restarted from the first hour." });
        return next;
      });
      setOffline(false);
    } catch (e) {
      if (e instanceof ApiError && e.message === "no such market") {
        setMk("live");
        setToast({ text: `The ${ticker} ${mk === "replay" ? "replay " : ""}market is not set up yet.` });
      } else setOffline(true);
    }
  }, [mk, ticker]);
  const loadFills = useCallback(() => api<Fill[]>(`/api/fills?m=${mk}`).then(setFills).catch(() => undefined), [mk]);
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
    setMarket(null);
    setCloses([]);
    const load = () => api<Close[]>(`/api/closes?m=${mk}`).then(setCloses).catch(() => undefined);
    void load();
    const id = setInterval(load, mk === "replay" ? 10_000 : 300_000);
    return () => clearInterval(id);
  }, [mk]);
  useEffect(() => {
    history.replaceState(null, "", mk === "live" ? location.pathname : `?m=${mk}`);
    setFills([]);
    void loadFills();
    const id = setInterval(loadFills, 5000);
    return () => clearInterval(id);
  }, [mk, loadFills]);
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

  /** Builds a desk transaction, asks the wallet to sign it, relays it and refreshes the views. */
  const run = useCallback(
    async (label: string, path: string, body: Record<string, unknown>, done: string) => {
      if (!owner || !signTransaction) return;
      setBusy(label);
      try {
        const { tx } = await api<{ tx: string }>(path, { owner, ...body });
        const signed = await signTransaction(Transaction.from(fromB64(tx)));
        const { signature } = await api<{ signature: string }>("/api/send", { tx: toB64(signed.serialize()) });
        setToast({ text: done, sig: signature });
        await Promise.all([loadAccount(), loadMarket(), loadFills()]);
      } catch (e) {
        setToast({ text: explain(e) });
      } finally {
        setBusy(null);
      }
    },
    [owner, signTransaction, loadAccount, loadMarket, loadFills],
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

  const closePosition = (p: Position, qty: number) =>
    run("close", "/api/tx/trade", { m: p.market, side: p.side, close: true, qty }, `Closed ${fmt2(qty)} units.`);

  const now = market?.priceTime ?? Date.now() / 1000;
  const live = market?.index ?? 0;
  const dayAgo = useMemo(() => dayAgoIndex(closes, now), [closes, now]);
  const change = dayAgo === null || !market ? null : live - dayAgo;
  const f = market?.funding;
  const v = (s: string) => (market ? s : "–");
  const held = account?.portfolio?.positions.find((p) => p.market === mk) ?? null;
  const chartPosition: ChartPosition | null =
    held && market && account?.portfolio
      ? {
          side: held.side,
          qty: Math.abs(held.qty),
          entry: held.breakEven,
          pnl: held.unrealized,
          liq: liquidationIndex(held.side, account.portfolio.equity, Math.abs(held.qty), held.mark, market.params.mmBps / 1e4),
        }
      : null;

  return (
    <div className="app">
      <header className="nav">
        <a className="brand" href="/" title="About SolVol Trade">
          <Logo />
          SolVol
        </a>
        <nav className="nav-links" aria-label="Pages">
          <a href="/app" aria-current="page">Trade</a>
          <a href="/#how">How it works</a>
          <a href="/#index">The index</a>
        </nav>
        <div className="spacer" />
        {offline && <span className="chip warn">Server offline</span>}
        <span className="chip"><i className="dot" />Solana devnet</span>
        <WalletButton open={walletMenu} setOpen={setWalletMenu} />
      </header>

      <main className="term">
        <section className="pane head" aria-label="Market">
          <div className="mkt">
            <span className="mkt-icon" aria-hidden="true"><Logo /></span>
            <div className="mkt-name">
              <strong>{ticker}</strong>
              <span>{mk === "replay" ? "The 4 December SOL crash, again" : `Perp on how much ${asset} moves`}</span>
            </div>
            <div className="seg" role="group" aria-label="Market">
              {(Object.keys(MARKETS) as Mk[]).map((k) => (
                <button key={k} aria-pressed={mk === k} onClick={() => setMk(k)}>{MARKETS[k].tab}</button>
              ))}
            </div>
          </div>
          <div className="figure" aria-live="polite">
            <span className={`big ${market ? "" : "skeleton"}`} title={`How much ${asset} moves, as yearly volatility from hourly Pyth prices. 60 means ${asset} moves like an asset with 60% yearly volatility.`}>
              {market ? fmtVol(live) : "00.0"}
            </span>
            <span className="figure-side">
              {market && <span className="band" title="Calm under 50, Normal 50 to 80, Shaky 80 to 120, Quake 120 and more">{band(live)}</span>}
              <span className={change === null ? "muted" : change >= 0 ? "up" : "down"}>
                {change === null || dayAgo === null ? "24h –" : `${change >= 0 ? "+" : "−"}${fmtVol(Math.abs(change))} (${change >= 0 ? "+" : "−"}${fmt2(Math.abs(change / dayAgo) * 100)}%) 24h`}
              </span>
            </span>
          </div>
          <dl className="stats">
            <div className="stat"><dt title="The perp price on chain. The keeper moves it toward the index in steps.">Mark</dt><dd>{v(fmtVol(market?.mark ?? 0))}</dd></div>
            <div className="stat"><dt>{mk === "replay" ? `${asset} price then` : `${asset} price (Pyth)`}</dt><dd>{market?.price ? `$${fmt2(market.price)}` : "–"}</dd></div>
            <div className="stat"><dt title="The total size of all open long positions">Open interest</dt><dd>{v(`${fmt2(market?.openInterest ?? 0)} units`)}</dd></div>
            <div className="stat">
              <dt title="Paid by the side most traders are on, to the maker desk that holds the other side">Funding / 8h</dt>
              <dd>{!f ? "–" : f.payer === "none" ? "0.00%" : `${fmt2(f.bpsPer8h / 100)}% ${f.payer} pay`}</dd>
            </div>
          </dl>
        </section>

        <section className="pane chart-pane" aria-labelledby="chart-h">
          <div className="pane-h">
            <h2 id="chart-h">Index</h2>
            {mk === "replay" && market?.priceTime ? (
              <span className="note warn" aria-live="polite">Replay of {replayFmt.format(market.priceTime * 1000)} · one past hour every 10 s</span>
            ) : (
              <span className="note">Drag to move, scroll to zoom</span>
            )}
            <div className="seg" role="group" aria-label="Chart range">
              {(["24h", "7d", "30d"] as const).map((r) => (
                <button key={r} aria-pressed={range === r} onClick={() => setRange(r)}>{r}</button>
              ))}
            </div>
          </div>
          {market && closes.length > 26 ? (
            <IndexChart
              closes={closes}
              live={live}
              price={market.price}
              now={now}
              range={range}
              ticker={ticker}
              asset={asset}
              position={chartPosition}
              fills={mk === "replay" ? [] : fills}
              owner={owner}
            />
          ) : (
            <div className="chart"><div className="chart-box skeleton" /></div>
          )}
        </section>

        <aside className="pane order" aria-label="Order">
          <TradePanel
            market={market}
            account={account}
            connected={!!owner}
            busy={busy}
            side={side}
            notional={notional}
            setSide={setSide}
            setNotional={setNotional}
            onConnect={() => setWalletMenu(true)}
            onOpen={(s, qty) => run("trade", "/api/tx/trade", { m: mk, side: s, close: false, qty }, `Opened ${fmt2(qty)} units ${s} VOL.`)}
          />
        </aside>

        <aside className="pane account" aria-label="Account">
          <AccountPanel
            connected={!!owner}
            account={account}
            busy={busy}
            onFaucet={faucet}
            onDeposit={(amount) => run("deposit", "/api/tx/onboard", { amount }, `Deposited ${fmtUsd(amount)} USDC as collateral.`)}
            onWithdraw={(amount) => run("withdraw", "/api/tx/withdraw", { amount }, `Withdrew ${fmtUsd(amount)} USDC to your wallet.`)}
          />
        </aside>

        <Bottom
          connected={!!owner}
          owner={owner}
          fills={fills}
          account={account}
          market={market}
          closes={closes}
          now={now}
          busy={busy}
          onClose={closePosition}
          onUseHedge={(n) => {
            setSide("long");
            setNotional(String(n));
          }}
        />
      </main>

      <footer className="status">
        <span><i className={`dot ${offline ? "off" : ""}`} />{offline ? "Server offline" : "Connected"}</span>
        <span>Oracle age {market ? `${market.oracleAgeSlots} slots` : "–"}</span>
        <span>Index from Pyth {asset}/USD · Engine: percolator-lean</span>
        <span className="spacer" />
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">Charts by TradingView</a>
      </footer>

      {toast && (
        <div className="toast" role="status">
          {toast.text} {toast.sig && <a href={explorer(toast.sig)} target="_blank" rel="noreferrer">View on explorer</a>}
        </div>
      )}
    </div>
  );
}
