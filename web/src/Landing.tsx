import { useEffect, useMemo, useState } from "react";
import { api, type Close, type MarketView } from "./api";
import { dayAgoIndex } from "./chart-data";
import { band, fmt2, fmtUsd, fmtVol } from "./format";
import { IndexChart } from "./IndexChart";
import { Logo } from "./Logo";
import { KEYS, loadRows, MarketPicker, type Row } from "./MarketPicker";
import { MARKETS, type Mk } from "./markets";
import "./landing.css";

const REPO = "https://github.com/immanueljanis/solvol-trade";
/** The open parts SolVol runs on, each with the job it does here. */
const STACK = [
  { name: "Solana devnet", role: "Settles every trade" },
  { name: "Pyth", role: "Live prices on chain" },
  { name: "percolator-lean", role: "The perp engine" },
  { name: "Lightweight Charts", role: "The charts" },
];
const BANDS = [
  { name: "Calm", to: 50 },
  { name: "Normal", to: 80 },
  { name: "Shaky", to: 120 },
  { name: "Quake", to: 160 },
] as const;
const COMPARE = [
  { product: "Spot", trade: "The price", gain: "The price goes up." },
  { product: "Perp", trade: "The direction", gain: "The price goes your way." },
  { product: "VOL perp", trade: "The size of the move", gain: "Long: the token moves more than its index says, up or down. Short: it moves less." },
] as const;

/** Polls one market every 5 s and its hourly closes every 5 min; both stay null or empty while the server is away. */
function useLiveMarket(mk: Mk) {
  const [market, setMarket] = useState<MarketView | null>(null);
  const [closes, setCloses] = useState<Close[]>([]);
  useEffect(() => {
    setMarket(null);
    setCloses([]);
    const m = () => api<MarketView>(`/api/market?m=${mk}`).then(setMarket).catch(() => undefined);
    const c = () => api<Close[]>(`/api/closes?m=${mk}`).then(setCloses).catch(() => undefined);
    void m();
    void c();
    const a = setInterval(m, 5000);
    const b = setInterval(c, 300_000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [mk]);
  return { market, closes };
}

/** Every live market with its index and 24-hour change, read at load and every minute. */
function useBoard() {
  const [rows, setRows] = useState<Row[]>(() => KEYS.map((k) => ({ mk: k, view: null, change: null })));
  useEffect(() => {
    const load = () => loadRows().then(setRows).catch(() => undefined);
    void load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);
  return rows;
}

/**
 * The landing page at /: volatility perps as a new futures segment, the live chart of one market (switchable, as in the
 * app), the live markets, how a trade works and the index method.
 */
export default function Landing() {
  const [mk, setMk] = useState<Mk>("live");
  const { ticker, asset } = MARKETS[mk];
  const { market, closes } = useLiveMarket(mk);
  const rows = useBoard();
  const live = market?.index ?? 0;
  const now = market?.priceTime ?? Date.now() / 1000;
  const dayAgo = useMemo(() => dayAgoIndex(closes, now), [closes, now]);
  const change = dayAgo === null || !market ? null : live - dayAgo;
  const f = market?.funding;
  const hedgeIndex = market ? live : 60;
  const hedgeUnits = (hedgeIndex * 10_000 * (30 / 365)) / 40_000;
  const marker = Math.min(100, (live / BANDS[BANDS.length - 1].to) * 100);

  return (
    <div className="landing">
      <header className="l-nav frame">
        <a className="l-brand" href="/"><Logo size={26} />SolVol</a>
        <nav aria-label="Sections">
          <a href="#markets">Markets</a>
          <a href="#how">How it works</a>
          <a href="#index">The index</a>
          <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
        </nav>
        <a className="btn primary" href="/app">Launch app</a>
      </header>

      <main>
        <section className="hero">
          <picture className="hero-art">
            <source media="(max-width: 809.98px)" srcSet="/art/hero-phone.png" />
            <source media="(max-width: 1199.98px)" srcSet="/art/hero-tablet.png" />
            <img src="/art/hero-desktop.png" alt="A winged classical figure in blue halftone, leaning into the wind" width={1672} height={941} fetchPriority="high" />
          </picture>
          <div className="hero-copy">
            <p className="eyebrow caps">Volatility futures on Solana</p>
            <h1>Trade how much a token&nbsp;moves.</h1>
            <p className="lede">SolVol opens a new futures segment: perpetuals on realized volatility. Go long when you expect big moves in either direction, short when you expect calm. Live on Solana devnet, no SOL needed.</p>
            <div className="ctas">
              <a className="btn primary lg" href="/app">Launch app</a>
              <a className="btn ghost lg" href="#markets">See the markets</a>
            </div>
          </div>
        </section>

        <section className="window frame" aria-label={`The live ${ticker} market`}>
          <div className="window-head">
            <MarketPicker mk={mk} onPick={setMk} />
            <div className="figure" aria-live="polite">
              <span className={`big ${market ? "" : "skeleton"}`}>{market ? fmtVol(live) : "00.0"}</span>
              <span className="figure-side">
                {market && <span className="band">{band(live)}</span>}
                <span className={change === null ? "muted" : change >= 0 ? "up" : "down"}>
                  {change === null || dayAgo === null ? "24h –" : `${change >= 0 ? "+" : "−"}${fmtVol(Math.abs(change))} (${change >= 0 ? "+" : "−"}${fmt2(Math.abs(change / dayAgo) * 100)}%) 24h`}
                </span>
              </span>
            </div>
            <dl className="stats">
              <div className="stat"><dt>{asset} price (Pyth)</dt><dd>{market?.price ? `$${fmt2(market.price)}` : "–"}</dd></div>
              <div className="stat"><dt>Mark</dt><dd>{market ? fmtVol(market.mark) : "–"}</dd></div>
              <div className="stat"><dt>Funding / 8h</dt><dd>{!f ? "–" : f.payer === "none" ? "0.00%" : `${fmt2(f.bpsPer8h / 100)}% ${f.payer} pay`}</dd></div>
            </dl>
          </div>
          <div className="window-chart">
            {market && closes.length > 26 ? (
              <IndexChart closes={closes} live={live} price={market.price} now={now} range="7d" wheel={false} ticker={ticker} asset={asset} label={`${ticker} over the last 7 days, now ${fmtVol(live)}`} />
            ) : (
              <div className="chart"><div className="chart-box skeleton" /></div>
            )}
          </div>
        </section>

        <section id="markets" className="segment" aria-labelledby="segment-h">
          <div className="segment-copy">
            <p className="eyebrow caps">A new futures segment</p>
            <h2 id="segment-h">Trade the move, not the direction.</h2>
            <p className="body">Spot and perps pay when you call the direction. A VOL perp pays when you call the size of the move. One unit pays 1 USDC for each index point.</p>
          </div>
          <table className="compare">
            <thead>
              <tr><th scope="col">Product</th><th scope="col">You trade</th><th scope="col">You gain when</th></tr>
            </thead>
            <tbody>
              {COMPARE.map((c) => (
                <tr key={c.product} className={c.product === "VOL perp" ? "ours" : undefined}>
                  <th scope="row">{c.product}</th><td>{c.trade}</td><td>{c.gain}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="board frame">
            <h3>Live markets</h3>
            <ul>
              {rows.map((r) => (
                <li key={r.mk}>
                  <a href={`/app?m=${r.mk}`}>
                    <span className="board-name"><strong>{MARKETS[r.mk].ticker}</strong><span>How much {MARKETS[r.mk].asset} moves</span></span>
                    <span className="board-index">{r.view ? fmtVol(r.view.index) : "–"}</span>
                    {r.view && <span className="band">{band(r.view.index)}</span>}
                    <span className={`board-change ${r.change === null ? "muted" : r.change >= 0 ? "up" : "down"}`}>{r.change === null ? "24h –" : `${r.change >= 0 ? "+" : "−"}${fmt2(Math.abs(r.change) * 100)}% 24h`}</span>
                    <span className="board-go">Trade</span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="board-note">A token gets a market when its Pyth price on Solana is fresh: less than one minute old. On 8 December SOL, JUP and JTO passed. The BTC and ETH feeds on Solana were hours old.</p>
          </div>
        </section>

        <section className="stack" aria-labelledby="stack-h">
          <h2 id="stack-h">From Pyth prices to perps on a public engine.</h2>
          <ul>
            {STACK.map((s) => <li key={s.name} className="frame"><strong>{s.name}</strong><span>{s.role}</span></li>)}
          </ul>
        </section>

        <section id="how" className="drench" aria-label="How it works">
          <article>
            <p className="eyebrow">01 / Long VOL</p>
            <h3>Gains when the token shakes.</h3>
            <p>Gains when the token moves more than its index says, up or down. For an unlock, a vote or a crash you see coming.</p>
          </article>
          <article>
            <p className="eyebrow">02 / Short VOL</p>
            <h3>Gains when the token is calm.</h3>
            <p>Gains when the token stays calmer than its index says. For the quiet weeks between events. Funding pays the less popular side.</p>
          </article>
          <article id="hedge">
            <p className="eyebrow">LP hedge</p>
            <h3>Gains when your pool loses to big moves.</h3>
            <p>A $10,000 {asset}/USDC pool loses more when {asset} moves a lot. For 30 days at index {fmtVol(hedgeIndex)}, {fmt2(hedgeUnits)} units long {ticker} (about {fmtUsd(hedgeUnits * (market?.mark || hedgeIndex))} USDC) offset that loss.</p>
          </article>
        </section>

        <section id="index" className="index" aria-labelledby="index-h">
          <div className="index-copy">
            <p className="eyebrow">The index</p>
            <h2 id="index-h">One number for how much a token moves.</h2>
            <p className="body">Hourly closes from Pyth go into an exponential average of squared moves, with a one-day half-life. The result is a yearly volatility in points: 60 means the token moves like an asset with 60% yearly volatility. Between closes the index moves with the live price.</p>
            <table className="payoff">
              <caption>One unit, index from 60 to 70, before fees and funding</caption>
              <tbody>
                <tr><th scope="row">Long VOL</th><td className="up">+10.00 USDC gain</td></tr>
                <tr><th scope="row">Short VOL</th><td className="down">−10.00 USDC loss</td></tr>
              </tbody>
            </table>
          </div>
          <div className="index-figure frame">
            <div className="formula">
              v ← λ·v + (1 − λ)·r², λ = 2^(−1/24)<br />
              {ticker} = 100 × √(8760 × v)
            </div>
            <div className="scale" role="img" aria-label={market ? `${ticker} is ${fmtVol(live)}, in the ${band(live)} band` : "Index bands"}>
              <div className="scale-track">
                {BANDS.map((b, i) => <span key={b.name} style={{ flexGrow: b.to - (i ? BANDS[i - 1].to : 0) }}>{b.name}</span>)}
                {market && <i className="scale-mark" style={{ left: `${marker}%` }}><b>{fmtVol(live)}</b></i>}
              </div>
            </div>
          </div>
        </section>

        <section className="steps" aria-labelledby="steps-h">
          <p className="eyebrow caps">From wallet to position</p>
          <h2 id="steps-h">Three steps</h2>
          <p className="body">No devnet SOL needed. The desk pays every fee.</p>
          <ol className="steps-card">
            <li><h3>Step I</h3><p>Connect a devnet wallet, Phantom or Solflare.</p></li>
            <li><h3>Step II</h3><p>Get 1,000 test USDC from the faucet and deposit it with one signature.</p></li>
            <li><h3>Step III</h3><p>Pick a market and open long or short VOL with one more signature. Close it any time.</p></li>
          </ol>
        </section>

        <section className="close">
          <p className="eyebrow caps">Live on Solana devnet</p>
          <h2>Your first trade needs two signatures and no SOL.</h2>
          <a className="btn primary lg" href="/app">Launch app</a>
        </section>
      </main>

      <footer className="l-foot">
        <a className="l-brand" href="/"><Logo size={22} />SolVol</a>
        <span className="muted">Solana devnet only. Test USDC has no value. Not financial advice.</span>
        <span className="spacer" />
        <a href="/app">Trade</a>
        <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">Charts by TradingView</a>
      </footer>
    </div>
  );
}
