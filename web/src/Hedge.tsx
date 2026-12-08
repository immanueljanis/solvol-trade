import { useState } from "react";
import { fmt2, fmtUsd, fmtVol } from "./format";

type Props = { index: number; mark: number; imBps: number; onUse: (notional: number) => void };

/**
 * LP hedge estimate. An LP in a constant-product pool loses about σ²/8 of the pool value per year to price moves
 * (LVR). Its change for a small change in σ, over the horizon T, is σ·V·T/4. A long of N units gains 100·N per unit
 * of σ, so N = σ·V·T/400 = I·V·T/40,000 with I = 100·σ.
 */
export function Hedge({ index, mark, imBps, onUse }: Props) {
  const [pool, setPool] = useState("10000");
  const [days, setDays] = useState("30");
  const v = Number(pool) || 0;
  const t = (Number(days) || 0) / 365;
  const units = (index * v * t) / 40_000;
  const notional = units * mark;
  return (
    <div className="hedge">
      <div className="hedge-form">
        <p className="hint">A liquidity pool loses money when SOL moves a lot. A long VOL position gains when SOL moves more than the index expects. This sizes that hedge.</p>
        <div className="btns">
          <label className="input"><span>Pool</span><input inputMode="decimal" value={pool} onChange={(e) => setPool(e.target.value)} /><span>USDC</span></label>
          <label className="input"><span>Horizon</span><input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /><span>days</span></label>
        </div>
      </div>
      <div className="hedge-out">
        <div><strong>{fmt2(units)}</strong> <span className="muted">units long VOL ≈ {fmtUsd(notional)} USDC, margin {fmtUsd((notional * imBps) / 1e4)} USDC</span></div>
        <div className="formula">N = I × V × T / 40,000 = {fmtVol(index)} × {fmtUsd(v)} × ({Number(days) || 0} / 365) / 40,000</div>
        <div className="row-end">
          <span className="hint">Estimate only. It assumes a constant-product pool and a small change in volatility.</span>
          <button className="btn sm ghost" onClick={() => onUse(Math.round(notional * 100) / 100)} disabled={notional <= 0}>Use this size</button>
        </div>
      </div>
    </div>
  );
}
