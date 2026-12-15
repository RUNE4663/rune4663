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
    <div className="rounded-[16px] border border-line bg-surface p-5 md:p-6">
      <div role="tablist" aria-label="Artifact lifecycle" className="grid grid-cols-6 gap-2">
        {STATES.map((st, n) => (
          <button
            key={st}
            role="tab"
            aria-selected={n === i}
            aria-label={st}
            onClick={() => setI(n)}
            onMouseEnter={() => setI(n)}
            className={`group flex flex-col items-center gap-2 rounded-[10px] border py-3 transition-colors duration-150 ${n === i ? "border-accent/50 bg-accent/12" : n < i ? "border-line bg-raised" : "border-line bg-transparent hover:bg-raised"}`}
          >
            <span className={`font-rune text-[24px] leading-none md:text-[28px] ${n <= i ? "text-accent-ink" : "text-fg-3"}`}>{STATE_RUNE[st].glyph}</span>
            <span className={`hidden text-[12px] sm:block ${n === i ? "text-fg" : "text-fg-3"}`}>{st}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-raised">
        <div className="h-full rounded-full bg-accent transition-transform duration-300 ease-out origin-left" style={{ transform: `scaleX(${(i + 1) / STATES.length})` }} />
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-[1fr_1.2fr]">
        <div>
          <p className="text-[19px] font-medium">{s} <span className="font-normal text-fg-3">· {r.name}, {r.meaning}</span></p>
          <p className="mt-2 text-[15px] leading-[1.6] text-fg-2">{r.detail}</p>
        </div>
        <pre className="overflow-x-auto rounded-[10px] border border-line bg-raised p-4 font-mono text-[12px] leading-[1.7] text-fg-2">
          <span className="text-fg-3">{"// receipt = keccak(prev, id, to, data, block)\n"}</span>
          {CALLS[s]}
        </pre>
      </div>
    </div>
  );
}
