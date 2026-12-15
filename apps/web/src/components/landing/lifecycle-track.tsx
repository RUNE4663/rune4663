"use client";

import { useState } from "react";
import { STATES, STATE_RUNE } from "@/lib/lifecycle";

const CALLS: Record<string, string> = {
  Draft: "registry.createDraft(name, symbol, divisibility, supply, uri)",
  Anchored: "registry.anchor(id, etchTxid)",
  Verified: "registry.verify(id, runeBlock, runeTx)  // attestor",
  Open: "launchpad.launch(id, charter, minOut)  // clones the mirror",
  Flowing: "launchpad.buy(id, minOut)  // first fill",
  Returned: "vault.fulfillReturn(returnId, btcTxid)  // last unit burned",
};

export function LifecycleTrack() {
  const [i, setI] = useState(2);
  const s = STATES[i]!;
  const r = STATE_RUNE[s];
  return (
    <div>
      <div role="tablist" aria-label="Artifact lifecycle" className="relative grid grid-cols-3 gap-y-8 md:grid-cols-6">
        <div className="absolute left-[8.33%] right-[8.33%] top-7 hidden h-px bg-line-strong md:block" aria-hidden />
        <div className="absolute left-[8.33%] top-7 hidden h-px bg-accent-ink transition-[width] duration-500 ease-out md:block" style={{ width: `${(i / (STATES.length - 1)) * 83.34}%` }} aria-hidden />
        {STATES.map((st, n) => (
          <button
            key={st}
            role="tab"
            aria-selected={n === i}
            aria-label={st}
            onClick={() => setI(n)}
            onMouseEnter={() => setI(n)}
            className="group relative flex flex-col items-center gap-2 px-2 text-center"
          >
            <span
              className={`relative z-10 grid size-14 place-items-center rounded-full border bg-surface font-rune text-[24px] leading-none transition-[transform,box-shadow,border-color,color] duration-200 group-hover:-translate-y-0.5 ${
                n === i ? "border-accent-ink text-accent-ink shadow-[0_0_0_6px_var(--heat),0_8px_24px_-8px_var(--glow)]" : n < i ? "border-line-strong text-accent-ink" : "border-line text-fg-3"
              }`}
            >
              {STATE_RUNE[st].glyph}
            </span>
            <span className="mt-1 font-mono text-[11px] text-fg-3">0{n + 1}</span>
            <span className={`text-[15px] font-medium tracking-[-0.01em] ${n === i ? "text-fg" : "text-fg-2"}`}>{st}</span>
            <span className="hidden text-[12.5px] leading-[1.45] text-fg-3 lg:block">{STATE_RUNE[st].name}, {STATE_RUNE[st].meaning}</span>
          </button>
        ))}
      </div>
      <div className="mt-8 grid gap-4 border-t border-line pt-6 md:grid-cols-[1fr_1.2fr]">
        <div>
          <p className="t-h3">{s} <span className="text-fg-3">· {r.name}</span></p>
          <p className="mt-3 text-[15px] leading-[1.6] text-fg-2">{r.detail}</p>
        </div>
        <pre className="overflow-x-auto rounded-[14px] border border-line bg-bg/50 p-4 font-mono text-[12px] leading-[1.7] text-fg-2">
          <span className="text-fg-3">{"// receipt = keccak(prev, id, to, data, block)\n"}</span>
          {CALLS[s]}
        </pre>
      </div>
    </div>
  );
}
