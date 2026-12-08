import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Close, type MarketView } from "./api";
import { dayAgoIndex } from "./chart-data";
import { band, fmt2, fmtVol } from "./format";
import { Logo } from "./Logo";
import { MARKETS, type Mk } from "./markets";

/** Calls close on a pointer press outside the element that matches selector, or on Escape. */
export function useDismiss(open: boolean, close: () => void, selector: string) {
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !(e.target as Element).closest(selector) && close();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, close, selector]);
}

export type Row = { mk: Mk; view: MarketView | null; change: number | null };
export const KEYS = Object.keys(MARKETS) as Mk[];

/** Every market's view and its index change over 24 hours, read from the same endpoints the terminal uses. */
export function loadRows(): Promise<Row[]> {
  return Promise.all(
    KEYS.map(async (mk) => {
      const [view, closes] = await Promise.all([api<MarketView>(`/api/market?m=${mk}`).catch(() => null), api<Close[]>(`/api/closes?m=${mk}`).catch(() => [])]);
      const ago = view ? dayAgoIndex(closes, view.priceTime ?? Date.now() / 1000) : null;
      return { mk, view, change: view && ago ? (view.index - ago) / ago : null };
    }),
  );
}

/** Funding per 8 hours as a signed rate: positive when longs pay, as on most perp venues. A rate under 0.005% shows as 0.00%. */
const fundingText = (f: MarketView["funding"]) => (f.payer === "none" || f.bpsPer8h < 0.5 ? "0.00%" : `${f.payer === "longs" ? "+" : "−"}${fmt2(f.bpsPer8h / 100)}%`);

/**
 * The market picker, as on Hyperliquid: the ticker with a chevron opens a table of every market with its index,
 * 24-hour change, funding and open interest, read each time it opens. Picking a row switches the terminal.
 */
export function MarketPicker({ mk, onPick }: { mk: Mk; onPick: (m: Mk) => void }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>(() => KEYS.map((k) => ({ mk: k, view: null, change: null })));
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ".picker");
  useEffect(() => {
    if (!open) return;
    let current = true;
    void loadRows().then((r) => current && setRows(r));
    return () => {
      current = false;
    };
  }, [open]);

  const pick = (m: Mk) => {
    setOpen(false);
    onPick(m);
    trigger.current?.focus();
  };
  const { ticker, asset } = MARKETS[mk];

  return (
    <div className="picker">
      <button ref={trigger} className="picker-btn" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        <span className="mkt-icon" aria-hidden="true"><Logo /></span>
        <span className="mkt-name">
          <strong>
            {ticker}
            <svg className="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
          </strong>
          <span>Perp on how much {asset} moves</span>
        </span>
      </button>
      {open && (
        <div className="picker-menu" role="dialog" aria-label="Markets">
          <table className="table">
            <thead>
              <tr>
                <th>Market</th><th className="r">Index</th><th className="r">24h</th><th className="r hide-sm">Funding / 8h</th><th className="r hide-sm">Open interest</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.mk} aria-current={r.mk === mk || undefined} onClick={() => pick(r.mk)}>
                  <td>
                    <button autoFocus={r.mk === mk} onClick={(e) => (e.stopPropagation(), pick(r.mk))}>{MARKETS[r.mk].ticker}</button>
                    {r.view && <span className="band">{band(r.view.index)}</span>}
                  </td>
                  <td className="r">{r.view ? fmtVol(r.view.index) : "–"}</td>
                  <td className={`r ${r.change === null ? "muted" : r.change >= 0 ? "up" : "down"}`}>{r.change === null ? "–" : `${r.change >= 0 ? "+" : "−"}${fmt2(Math.abs(r.change) * 100)}%`}</td>
                  <td className="r hide-sm">{r.view ? fundingText(r.view.funding) : "–"}</td>
                  <td className="r hide-sm">{r.view ? `${fmt2(r.view.openInterest)} units` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="picker-note">Each index is the yearly realized volatility of the asset, from hourly Pyth prices.</p>
        </div>
      )}
    </div>
  );
}
