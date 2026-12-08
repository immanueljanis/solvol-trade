import { useEffect, useMemo, useState } from "react";
import { api, type Close, type MarketView } from "./api";
import { dayAgoIndex } from "./chart-data";
import { band, fmt2, fmtUsd, fmtVol } from "./format";
import { IndexChart } from "./IndexChart";
import { Logo } from "./Logo";
import "./landing.css";

const REPO = "https://github.com/immanueljanis/solvol-trade";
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
      <div className="beams" aria-hidden="true"><i /><i /><i /><i /><i /></div>

      <header className="l-nav">
        <a className="brand" href="/"><Logo size={26} />SolVol</a>
        <nav aria-label="Sections">
          <a href="#how">How it works</a>
          <a href="#index">The index</a>
          <a href="#hedge">LP hedge</a>
        </nav>
        <a className="btn primary sm" href="/app">Launch app</a>
      </header>

      <main>
        <section className="hero">
          <p className="badge"><i className="live-dot" />Live on Solana devnet · prices from Pyth</p>
          <h1>Trade how much SOL&nbsp;moves.</h1>
          <p className="lede">SOL-VOL is a perpetual future on the realized volatility of SOL. Go long when you expect big moves in either direction. Go short when you expect calm.</p>
          <div className="ctas">
            <a className="btn primary lg" href="/app">Launch app</a>
            <a className="btn ghost lg" href="#index">How the index works</a>
          </div>
        </section>

        <section className="window" aria-label="The live SOL-VOL market">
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

        <section className="built" aria-label="Built on">
          <span>Built on</span>
          <ul>
            <li>Solana</li>
            <li>Pyth</li>
            <li>percolator-lean</li>
            <li>Lightweight Charts</li>
          </ul>
        </section>

        <section id="how" className="how" aria-labelledby="how-h">
          <h2 id="how-h">One number. Two ways to trade it.</h2>
          <div className="bento">
            <article className="b b-sides">
              <h3>Long or short the shaking</h3>
              <div className="sides-2">
                <div>
                  <p className="side-name up">Long VOL</p>
                  <p>Gains when SOL moves more than the index says. For an unlock, a vote or a crash you see coming.</p>
                </div>
                <div>
                  <p className="side-name down">Short VOL</p>
                  <p>Gains when SOL stays calmer than the index says. For the quiet weeks between events.</p>
                </div>
              </div>
              <table className="payoff">
                <caption>One unit, index from 60 to 70, before fees and funding</caption>
                <tbody>
                  <tr><th scope="row">Long VOL</th><td className="up">+10.00 USDC gain</td></tr>
                  <tr><th scope="row">Short VOL</th><td className="down">−10.00 USDC loss</td></tr>
                </tbody>
              </table>
            </article>

            <article className="b b-steps">
              <h3>Start with no SOL</h3>
              <ol>
                <li><b>Connect a devnet wallet.</b> Phantom or Solflare.</li>
                <li><b>Get 1,000 test USDC.</b> The faucet is one click.</li>
                <li><b>Deposit, then trade.</b> One signature each. The desk pays every fee.</li>
              </ol>
            </article>

            <article className="b b-index" id="index">
              <h3>The index</h3>
              <p>Hourly SOL/USD closes from Pyth go into an exponential average of squared moves, with a one-day half-life. The result is a yearly volatility.</p>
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
            </article>

            <article className="b b-hedge" id="hedge">
              <h3>Hedge a liquidity pool</h3>
              <p>A SOL/USDC pool loses value when SOL moves a lot. A long VOL position gains in the same case.</p>
              <p className="hedge-line">
                <span className="muted">$10,000 pool, 30 days, index {fmtVol(hedgeIndex)}</span>
                <b>{fmt2(hedgeUnits)} units long VOL</b>
                <span className="muted">≈ {fmtUsd(hedgeUnits * (market?.mark || hedgeIndex))} USDC</span>
              </p>
              <p className="muted small">N = I × V × T / 40,000. The app has the calculator.</p>
            </article>

            <article className="b b-replay">
              <h3>Replay the crash</h3>
              <p>The replay market runs the 3 to 4 December 2026 drop again, when SOL fell 19.7% in a day. One past hour passes every 10 seconds, on the same engine.</p>
              <a className="link" href="/app?m=replay">Trade the replay</a>
            </article>
          </div>
        </section>

        <section className="close">
          <h2>Your first trade needs two signatures and no SOL.</h2>
          <a className="btn primary lg" href="/app">Launch app</a>
        </section>
      </main>

      <footer className="l-foot">
        <span>Solana devnet only. Test USDC has no value. Not financial advice.</span>
        <span className="spacer" />
        <a href={REPO} target="_blank" rel="noreferrer">Source on GitHub</a>
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">Charts by TradingView</a>
      </footer>
    </div>
  );
}
