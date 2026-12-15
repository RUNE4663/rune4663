"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { CandlestickSeries, ColorType, createChart, HistogramSeries, type IChartApi, type UTCTimestamp } from "lightweight-charts";

type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
const INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;

function css(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function PriceChart({ id, fallback }: { id: number; fallback: React.ReactNode }) {
  const [interval, setInterval] = useState<(typeof INTERVALS)[number]>("5m");
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const { data } = useQuery({
    queryKey: ["candles", id, interval],
    queryFn: async () => ((await (await fetch(`/api/v1/markets/${id}/candles?interval=${interval}`)).json()).data?.candles ?? []) as Candle[],
    refetchInterval: 10_000,
  });

  useEffect(() => {
    if (!host.current || !data?.length) return;
    const c = createChart(host.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: css("--fg-3"), fontFamily: "var(--font-jetbrains), monospace", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { color: css("--line") }, horzLines: { color: css("--line") } },
      rightPriceScale: { borderColor: css("--line") },
      timeScale: { borderColor: css("--line"), timeVisible: true },
      crosshair: { vertLine: { color: css("--fg-3") }, horzLine: { color: css("--fg-3") } },
    });
    const candles = c.addSeries(CandlestickSeries, { upColor: css("--pos"), downColor: css("--neg"), wickUpColor: css("--pos"), wickDownColor: css("--neg"), borderVisible: false, priceFormat: { type: "price", precision: 10, minMove: 1e-10 } });
    candles.setData(data.map((d) => ({ ...d, time: d.time as UTCTimestamp })));
    const vol = c.addSeries(HistogramSeries, { priceScaleId: "", color: css("--accent") + "55", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    vol.setData(data.map((d) => ({ time: d.time as UTCTimestamp, value: d.volume })));
    c.timeScale().fitContent();
    chart.current = c;
    return () => c.remove();
  }, [data]);

  return (
    <div className="rounded-[16px] border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="text-[15px] font-medium">Price · ETH</h2>
        <div className="flex gap-1" role="tablist" aria-label="Interval">
          {INTERVALS.map((i) => (
            <button key={i} role="tab" aria-selected={i === interval} onClick={() => setInterval(i)} className={`h-7 rounded-[6px] px-2 font-mono text-[12px] transition-colors duration-150 ${i === interval ? "bg-raised text-fg" : "text-fg-3 hover:text-fg"}`}>{i}</button>
          ))}
        </div>
      </div>
      {data?.length ? <div ref={host} className="h-[360px] w-full" /> : <div className="p-5">{fallback}</div>}
    </div>
  );
}
