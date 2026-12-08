import { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Close, Fill } from "./api";
import { chartData, fillMarks } from "./chart-data";
import { fmt2, fmtSigned, fmtVol } from "./format";

export type Range = "24h" | "7d" | "30d";

/** Canvas colors. The chart draws on a canvas and cannot read the CSS tokens, so these repeat them as hex. */
const C = {
  muted: "rgba(0, 0, 0, 0.62)", grid: "rgba(7, 0, 255, 0.07)", line: "rgba(7, 0, 255, 0.4)", accent: "#0700ff", bar: "rgba(7, 0, 255, 0.28)", label: "#000000",
  cross: "rgba(7, 0, 255, 0.55)", short: "#d11a33", ink: "#000000", otherLong: "rgba(7, 0, 255, 0.32)", otherShort: "rgba(209, 26, 51, 0.32)",
};
const FONT = '"Geist Mono", ui-monospace, monospace';
/** The chart shows UTC. Moving every time by the local offset makes its axis and crosshair show local wall time. */
const ZONE = -new Date().getTimezoneOffset() * 60;
const BARS: Record<Range, number> = { "24h": 25, "7d": 169, "30d": 721 };
const hourFmt = new Intl.DateTimeFormat([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

/** The viewer's open position on this market: its entry index and live PnL (both null when unknown) and its liquidation index. */
export type ChartPosition = { side: "long" | "short"; qty: number; entry: number | null; pnl: number | null; liq: number | null };
type Props = {
  closes: Close[]; live: number; price?: number; now: number; range: Range; wheel?: boolean; label?: string;
  ticker?: string; asset?: string; position?: ChartPosition | null; fills?: Fill[]; owner?: string | null;
};
type Api = { chart: IChartApi; area: ISeriesApi<"Area">; bars: ISeriesApi<"Histogram">; markers: ISeriesMarkersPluginApi<Time>; lines: IPriceLine[] };

/**
 * The interactive index chart (TradingView Lightweight Charts). The upper pane is the index as an area, one point per
 * hourly close and the live value at the right edge, with a dashed line and an axis tag at the live value. The lower
 * pane is how much the asset moved in each hour; the live hour is in the index color. Drag to pan, Ctrl + scroll or
 * pinch to zoom, a sideways swipe to pan (unless `wheel` is false), and hover to read one hour in the legend. A
 * plain vertical scroll over the chart scrolls the page: the chart fills most of a laptop screen, and the positions
 * are below it. The wheel zooms only while Ctrl or ⌘ is down, because the chart zooms on the small vertical part of a
 * sideways trackpad swipe. Trades show as bubbles on their hour: the viewer's own trades large with a label, other
 * traders' small. A label on the live point would run under the price scale, so a trade there has none; the PnL tag
 * carries it. An open position adds its liquidation line, its entry line when the entry is known, and a PnL tag at
 * the live point.
 */
export function IndexChart({ closes, live, price, now, range, wheel = true, label, ticker = "SOL-VOL", asset = "SOL", position = null, fills = [], owner = null }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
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
      handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true },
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
    const markers = createSeriesMarkers(area, [] as SeriesMarker<Time>[]);
    chart.panes()[1]?.setStretchFactor(0.3);
    chart.subscribeCrosshairMove((p) => setHover(p.time === undefined ? null : (p.time as number)));
    void document.fonts?.ready.then(() => chart.applyOptions({ layout: { fontFamily: FONT } }));
    api.current = { chart, area, bars, markers, lines: [] };
    shown.current = "";
    const el = box.current!;
    let zoom = false;
    const pageScroll = (e: WheelEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (wheel && ctrl !== zoom) {
        zoom = ctrl;
        chart.applyOptions({ handleScale: { mouseWheel: zoom } });
      }
      if (!ctrl && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) e.stopPropagation();
    };
    el.addEventListener("wheel", pageScroll, { capture: true });
    return () => {
      el.removeEventListener("wheel", pageScroll, { capture: true });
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

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const marks = fillMarks(fills, data.index.map((p) => p.t), owner);
    const lastT = data.index.at(-1)?.t;
    a.markers.setMarkers(
      marks.map((f) => ({
        time: (f.time + ZONE) as UTCTimestamp,
        position: "atPriceMiddle" as const,
        price: f.price,
        shape: "circle" as const,
        color: f.mine ? (f.side === "long" ? C.accent : C.short) : f.side === "long" ? C.otherLong : C.otherShort,
        size: f.mine ? 1.6 : 0.7,
        text: f.mine && f.time !== lastT ? `${f.close ? "Close" : f.side === "long" ? "Long" : "Short"} ${fmt2(f.qty)}` : undefined,
      })),
    );
  }, [data, fills, owner]);

  const entry = position?.entry == null ? null : Math.round(position.entry * 10) / 10;
  const liq = position?.liq && Math.round(position.liq * 10) / 10;
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    for (const l of a.lines) a.area.removePriceLine(l);
    a.lines = [];
    if (entry !== null) a.lines.push(a.area.createPriceLine({ price: entry, color: C.ink, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "Entry" }));
    if (liq) a.lines.push(a.area.createPriceLine({ price: liq, color: C.short, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: "Liquidation" }));
  }, [entry, liq]);

  useEffect(() => {
    const a = api.current;
    const el = tag.current;
    if (!a || !el) return;
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const last = data.index.at(-1);
        const x = last ? a.chart.timeScale().timeToCoordinate((last.t + ZONE) as UTCTimestamp) : null;
        const y = last ? a.area.priceToCoordinate(last.value) : null;
        if (!position || x === null || y === null) return void (el.hidden = true);
        el.hidden = false;
        const fits = x - 14 - el.offsetWidth >= 4;
        const left = fits ? x - 14 - el.offsetWidth : Math.max(4, x - el.offsetWidth);
        el.style.transform = `translate(${box.current!.offsetLeft + left}px, ${box.current!.offsetTop + (fits ? y : y - 12)}px) translateY(${fits ? -50 : -100}%)`;
      });
    };
    place();
    a.chart.timeScale().subscribeVisibleLogicalRangeChange(place);
    a.chart.timeScale().subscribeSizeChange(place);
    return () => {
      cancelAnimationFrame(frame);
      a.chart.timeScale().unsubscribeVisibleLogicalRangeChange(place);
      a.chart.timeScale().unsubscribeSizeChange(place);
    };
  }, [data, position]);

  const at = (hover !== null && byTime.get(hover)) || null;
  const lastMove = data.moves.at(-1);
  const t = at ? at.t : now;
  const index = at ? at.index : live;
  const move = at ? at.move : lastMove;

  return (
    <figure className="chart" aria-label={label ?? `${ticker} chart, now ${fmtVol(live)}`}>
      <div className="chart-legend" aria-live="off">
        <span className="muted">{hourFmt.format(t * 1000)}{!at || at.move.live ? " · live" : ""}</span>
        <span><i className="key index" />{ticker} <b>{fmtVol(index)}</b></span>
        {move && (
          <span>
            <i className="key move" />{asset} {at && !at.move.live ? "that hour" : "this hour"}{" "}
            <b className={move.signed >= 0 ? "up" : "down"}>{move.signed >= 0 ? "+" : "−"}{fmt2(Math.abs(move.signed))}%</b>
          </span>
        )}
      </div>
      <div ref={box} className="chart-box" />
      <div ref={tag} className={`pnl-tag ${position && position.pnl !== null && position.pnl < 0 ? "loss" : "gain"}`} hidden aria-hidden="true">
        {position && <>You · {position.side === "long" ? "Long" : "Short"} {fmt2(position.qty)}{position.pnl !== null && <> · {fmtSigned(position.pnl)} USDC</>}</>}
      </div>
    </figure>
  );
}
