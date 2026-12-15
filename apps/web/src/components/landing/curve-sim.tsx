"use client";

import { useMemo, useState } from "react";
import { fmtNum } from "@/lib/format";

const SUPPLY = 100_000_000;
const W = 520, H = 240, PAD = 28;

/** Same constant-product math as RuneLaunchpad.quoteBuy, run in the browser. */
export function CurveSim({ virtualEth, compact = false }: { virtualEth: number; compact?: boolean }) {
  const [eth, setEth] = useState(1.5);
  const maxEth = virtualEth * 20;
  const out = (x: number) => SUPPLY - (virtualEth * SUPPLY) / (virtualEth + x);
  const spot = (x: number) => (virtualEth + x) ** 2 / (virtualEth * SUPPLY);

  const path = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const x = (maxEth * i) / 80;
      pts.push(`${PAD + (x / maxEth) * (W - PAD * 2)},${H - PAD - (out(x) / SUPPLY) * (H - PAD * 2)}`);
    }
    return pts.join(" ");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [virtualEth]);

  const sold = out(eth);
  const px = PAD + (eth / maxEth) * (W - PAD * 2);
  const py = H - PAD - (sold / SUPPLY) * (H - PAD * 2);
  const startPrice = spot(0);
  const nowPrice = spot(eth);

  return (
    <div className={compact ? "" : "heat rounded-[18px] border border-line bg-surface p-5 md:p-6"}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className={compact ? "font-mono text-[12px] text-fg-3" : "text-[15px] font-medium"}>{compact ? "quoteBuy" : "Curve simulator"}</p>
        <p className="font-mono text-[12px] text-fg-3">{virtualEth} ETH virtual reserve</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full touch-none select-none" role="img" aria-label={`Raising ${eth} ETH sells ${Math.round((sold / SUPPLY) * 100)}% of supply`}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={PAD} x2={W - PAD} y1={H - PAD - f * (H - PAD * 2)} y2={H - PAD - f * (H - PAD * 2)} stroke="var(--line)" />
            <text x={PAD - 6} y={H - PAD - f * (H - PAD * 2) + 4} textAnchor="end" className="fill-fg-3 font-mono text-[10px]">{f * 100}%</text>
          </g>
        ))}
        <line x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} stroke="var(--line-strong)" />
        <polyline points={path} fill="none" stroke="var(--fg-3)" strokeWidth="1.5" />
        <polyline points={path.split(" ").filter((p) => Number(p.split(",")[0]) <= px).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2.5" />
        <line x1={px} x2={px} y1={py} y2={H - PAD} stroke="var(--accent)" strokeDasharray="3 3" />
        <circle cx={px} cy={py} r="6" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
        <text x={W - PAD} y={H - 8} textAnchor="end" className="fill-fg-3 font-mono text-[10px]">{maxEth} ETH raised</text>
      </svg>
      <label className="mt-4 block">
        <span className="sr-only">ETH raised</span>
        <input type="range" min={0.01} max={maxEth} step={0.01} value={eth} onChange={(e) => setEth(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
      </label>
      <dl className={`mt-4 grid grid-cols-2 gap-x-6 gap-y-3 font-mono text-[13px] tnum ${compact ? "" : "sm:grid-cols-4"}`}>
        <div><dt className="text-fg-3">ETH in</dt><dd className="mt-1 text-[15px] text-fg">{fmtNum(eth, 3)}</dd></div>
        <div><dt className="text-fg-3">Supply sold</dt><dd className="mt-1 text-[15px] text-fg">{fmtNum((sold / SUPPLY) * 100, 3)}%</dd></div>
        <div><dt className="text-fg-3">Price move</dt><dd className="mt-1 text-[15px] text-accent-ink">{fmtNum(nowPrice / startPrice, 3)}x</dd></div>
        <div><dt className="text-fg-3">Platform fee</dt><dd className="mt-1 text-[15px] text-fg">0%</dd></div>
      </dl>
    </div>
  );
}
