import { useEffect, useMemo, useState } from "react";
import { api, type Close, type MarketView } from "./api";
import { dayAgoIndex } from "./chart-data";
import { band, fmt2, fmtUsd, fmtVol } from "./format";
import { IndexChart } from "./IndexChart";
import { Logo } from "./Logo";
import "./landing.css";

const REPO = "https://github.com/immanueljanis/solvol-trade";
const STACK = ["Solana", "Devnet", "Pyth", "Percolator-lean", "Lightweight Charts"];
const BANDS = [
  { name: "Calm", to: 50 },
  { name: "Normal", to: 80 },
  { name: "Shaky", to: 120 },
  { name: "Quake", to: 160 },
] as const;

/** Polls the live market every 5 s and its hourly closes every 5 min; both stay null or empty while the server is away. */
function useLiveMarket() {
  const [market, setMarket] = useState<MarketView | null>(null);
  const [closes, setCloses] = useState<Close[]>([]);
  useEffect(() => {
    const m = () => api<MarketView>("/api/market?m=live").then(setMarket).catch(() => undefined);
    const c = () => api<Close[]>("/api/closes?m=live").then(setCloses).catch(() => undefined);
    void m();
    void c();
    const a = setInterval(m, 5000);
    const b = setInterval(c, 300_000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, []);
  return { market, closes };
}

/** The landing page at /: what SOL-VOL is, the live market as the main figure, and how a trade works. */
export default function Landing() {
  const { market, closes } = useLiveMarket();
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
          <a href="#how">How it works</a>
          <a href="#index">The index</a>
          <a href="#hedge">LP hedge</a>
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
            <p className="eyebrow caps">SOL moves. Trade how much.</p>
            <h1>A perp on how much SOL&nbsp;moves.</h1>
            <p className="lede">SOL-VOL is a perpetual future on the realized volatility of SOL. Go long when you expect big moves in either direction. Go short when you expect calm. JUP-VOL and JTO-VOL work the same way. Live on Solana devnet, no SOL needed.</p>
            <div className="ctas">
              <a className="btn primary lg" href="/app">Launch app</a>
              <a className="btn ghost lg" href="#how">How it works</a>
            </div>
          </div>
        </section>

        <section className="window frame" aria-label="The live SOL-VOL market">
          <div className="window-head">
            <div className="mkt">
              <span className="mkt-icon" aria-hidden="true"><Logo /></span>
              <div className="mkt-name"><strong>SOL-VOL</strong><span>Perp on how much SOL moves</span></div>
            </div>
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
              <div className="stat"><dt>SOL price (Pyth)</dt><dd>{market?.price ? `$${fmt2(market.price)}` : "–"}</dd></div>
              <div className="stat"><dt>Mark</dt><dd>{market ? fmtVol(market.mark) : "–"}</dd></div>
              <div className="stat"><dt>Funding / 8h</dt><dd>{!f ? "–" : f.payer === "none" ? "0.00%" : `${fmt2(f.bpsPer8h / 100)}% ${f.payer} pay`}</dd></div>
            </dl>
          </div>
          <div className="window-chart">
            {market && closes.length > 26 ? (
              <IndexChart closes={closes} live={live} price={market.price} now={now} range="7d" wheel={false} label={`SOL-VOL over the last 7 days, now ${fmtVol(live)}`} />
            ) : (
              <div className="chart"><div className="chart-box skeleton" /></div>
            )}
          </div>
        </section>

        <section className="stack" aria-labelledby="stack-h">
          <p className="eyebrow caps">Built on the open Solana stack</p>
          <h2 id="stack-h">From one Pyth price to a perp on a public engine.</h2>
          <ul>
            {STACK.map((s) => <li key={s} className="frame">{s}</li>)}
          </ul>
        </section>

        <section id="how" className="drench" aria-label="How it works">
          <article>
            <p className="eyebrow">01 / Long VOL</p>
            <h3>Gains when SOL shakes.</h3>
            <p>Gains when SOL moves more than the index says, up or down. For an unlock, a vote or a crash you see coming.</p>
          </article>
          <article>
            <p className="eyebrow">02 / Short VOL</p>
            <h3>Gains when SOL is calm.</h3>
            <p>Gains when SOL stays calmer than the index says. For the quiet weeks between events. Funding pays the less popular side.</p>
          </article>
          <article id="hedge">
            <p className="eyebrow">03 / LP hedge</p>
            <h3>{fmt2(hedgeUnits)} units long VOL.</h3>
            <p>A $10,000 SOL/USDC pool for 30 days at index {fmtVol(hedgeIndex)} hedges with {fmt2(hedgeUnits)} units, about {fmtUsd(hedgeUnits * (market?.mark || hedgeIndex))} USDC. N = I × V × T / 40,000.</p>
          </article>
        </section>

        <section id="index" className="index" aria-labelledby="index-h">
          <div className="index-copy">
            <p className="eyebrow">The index</p>
            <h2 id="index-h">One number for how much SOL moves.</h2>
            <p className="body">Hourly SOL/USD closes from Pyth go into an exponential average of squared moves, with a one-day half-life. The result is a yearly volatility in points. Between closes the index moves with the live price.</p>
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
              SOL-VOL = 100 × √(8760 × v)
            </div>
            <div className="scale" role="img" aria-label={market ? `The index is ${fmtVol(live)}, in the ${band(live)} band` : "Index bands"}>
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
            <li><h3>Step III</h3><p>Open long or short VOL with one more signature. Close it any time.</p></li>
          </ol>
        </section>

        <section className="replay frame" aria-labelledby="replay-h">
          <div>
            <p className="eyebrow">Replay</p>
            <h2 id="replay-h">Trade the 4 December crash again.</h2>
            <p className="body">SOL fell 19.7% in a day. The replay market runs those hours again, one past hour every 10 seconds, on the same engine.</p>
          </div>
          <a className="btn ghost lg" href="/app?m=replay">Open the replay</a>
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
