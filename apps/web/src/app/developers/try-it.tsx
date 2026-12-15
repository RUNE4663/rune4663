"use client";

import { useState } from "react";
import { Btn, inputCls, Panel } from "@/components/ui";

export function TryIt() {
  const [path, setPath] = useState("/api/v1/contracts");
  const [out, setOut] = useState("");
  const [ms, setMs] = useState<number | null>(null);
  async function run() {
    if (!path.startsWith("/api/")) return;
    const t = performance.now();
    const r = await fetch(path);
    setMs(Math.round(performance.now() - t));
    setOut(JSON.stringify(await r.json(), null, 2).slice(0, 4000));
  }
  return (
    <Panel title="Try it" meta={ms != null ? `${ms} ms` : "live"}>
      <div className="flex gap-2">
        <input className={`${inputCls} font-mono text-[13px]`} value={path} onChange={(e) => setPath(e.target.value)} aria-label="Path" />
        <Btn onClick={run}>Send</Btn>
      </div>
      {out ? <pre className="mt-3 max-h-80 overflow-auto rounded-[10px] bg-raised p-3 font-mono text-[11px] leading-[1.6] text-fg-2">{out}</pre> : null}
    </Panel>
  );
}
