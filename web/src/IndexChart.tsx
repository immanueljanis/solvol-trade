import { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Close } from "./api";
import { chartData } from "./chart-data";
import { fmt2, fmtVol } from "./format";

export type Range = "24h" | "7d" | "30d";

/** Canvas colors. The chart draws on a canvas and cannot read the CSS tokens, so these repeat them as hex. */
const C = { muted: "rgba(0, 0, 0, 0.62)", grid: "rgba(7, 0, 255, 0.07)", line: "rgba(7, 0, 255, 0.4)", accent: "#0700ff", bar: "rgba(7, 0, 255, 0.28)", label: "#000000", cross: "rgba(7, 0, 255, 0.55)" };
const FONT = '"Geist Mono", ui-monospace, monospace';
/** The chart shows UTC. Moving every time by the local offset makes its axis and crosshair show local wall time. */
const ZONE = -new Date().getTimezoneOffset() * 60;
const BARS: Record<Range, number> = { "24h": 25, "7d": 169, "30d": 721 };
const hourFmt = new Intl.DateTimeFormat([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

type Props = { closes: Close[]; live: number; price?: number; now: number; range: Range; wheel?: boolean; label?: string };

/**
 * The interactive SOL-VOL chart (TradingView Lightweight Charts). The upper pane is the index as an area, one point per
 * hourly close and the live value at the right edge, with a dashed line and an axis tag at the live value. The lower
 * pane is how much SOL moved in each hour; the live hour is in the index color. Drag to pan, scroll or pinch to zoom
 * (unless `wheel` is false), and hover to read one hour in the legend.
 */
export function IndexChart({ closes, live, price, now, range, wheel = true, label }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<{ chart: IChartApi; area: ISeriesApi<"Area">; bars: ISeriesApi<"Histogram"> } | null>(null);
  const shown = useRef<string>("");
  const [hover, setHover] = useState<number | null>(null);
  const data = useMemo(() => chartData(closes, now, live, price), [closes, now, live, price]);
  const byTime = useMemo(() => new Map(data.index.map((p, i) => [p.t + ZONE, { t: p.t, index: p.value, move: data.moves[i] }])), [data]);

  useEffect(() => {
    const chart = createChart(box.current!, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: C.muted,
        fontFamily: FONT,
        fontSize: 11,
        panes: { separatorColor: C.line, separatorHoverColor: "rgba(7, 0, 255, 0.08)", enableResize: false },
      },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 2, minBarSpacing: 1.5 },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: C.cross, style: LineStyle.Dashed, labelBackgroundColor: C.label },
        horzLine: { color: C.cross, style: LineStyle.Dashed, labelBackgroundColor: C.label },
      },
      handleScroll: { mouseWheel: wheel, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: wheel, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true },
    });
    const area = chart.addSeries(AreaSeries, {
      lineColor: C.accent,
      lineWidth: 2,
      topColor: "rgba(7, 0, 255, 0.20)",
      bottomColor: "rgba(7, 0, 255, 0.0)",
      priceFormat: { type: "price", precision: 1, minMove: 0.1 },
      priceLineColor: C.accent,
      priceLineStyle: LineStyle.Dashed,
      crosshairMarkerRadius: 4,
      crosshairMarkerBorderColor: "#f5f5f5",
      crosshairMarkerBackgroundColor: C.accent,
    });
    const bars = chart.addSeries(
      HistogramSeries,
      { color: C.bar, priceFormat: { type: "custom", minMove: 0.01, formatter: (v: number) => `${v.toFixed(2)}%` }, priceLineVisible: false, lastValueVisible: false },
      1,
    );
    chart.panes()[1]?.setStretchFactor(0.3);
    chart.subscribeCrosshairMove((p) => setHover(p.time === undefined ? null : (p.time as number)));
    void document.fonts?.ready.then(() => chart.applyOptions({ layout: { fontFamily: FONT } }));
    api.current = { chart, area, bars };
    shown.current = "";
    return () => {
      api.current = null;
      chart.remove();
    };
  }, [wheel]);

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    a.area.setData(data.index.map((p) => ({ time: (p.t + ZONE) as UTCTimestamp, value: p.value })));
    a.bars.setData(data.moves.map((p) => ({ time: (p.t + ZONE) as UTCTimestamp, value: p.value, color: p.live ? C.accent : C.bar })));
    const n = data.index.length;
    if (n && shown.current !== range) {
      shown.current = range;
      a.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - BARS[range]), to: n + 1 });
    }
  }, [data, range]);

  const at = (hover !== null && byTime.get(hover)) || null;
  const lastMove = data.moves.at(-1);
  const t = at ? at.t : now;
  const index = at ? at.index : live;
  const move = at ? at.move : lastMove;

  return (
    <figure className="chart" aria-label={label ?? `SOL-VOL chart, now ${fmtVol(live)}`}>
      <div className="chart-legend" aria-live="off">
        <span className="muted">{hourFmt.format(t * 1000)}{!at || at.move.live ? " · live" : ""}</span>
        <span><i className="key index" />SOL-VOL <b>{fmtVol(index)}</b></span>
        {move && (
          <span>
            <i className="key move" />SOL {at && !at.move.live ? "that hour" : "this hour"}{" "}
            <b className={move.signed >= 0 ? "up" : "down"}>{move.signed >= 0 ? "+" : "−"}{fmt2(Math.abs(move.signed))}%</b>
          </span>
        )}
      </div>
      <div ref={box} className="chart-box" />
    </figure>
  );
}
