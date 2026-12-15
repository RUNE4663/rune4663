"use client";

import { useState } from "react";
import { Btn, inputCls, Panel } from "@/components/ui";
import { timeAgo } from "@/lib/format";

type Row = { id: string; action: string; input: unknown; output: unknown; status: string; reason: string; createdAt: string };

export function AgentConsole({ artifacts, initial }: { artifacts: { id: number; runeName: string; symbol: string }[]; initial: Row[] }) {
  const [log, setLog] = useState(initial);
  const [artifactId, setArtifactId] = useState(artifacts[0]?.id ?? 0);
  const [action, setAction] = useState("market-digest");
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    await fetch("/api/v1/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, artifactId }) });
    const r = await fetch("/api/v1/agent");
    setLog((await r.json()).data.log);
    setBusy(false);
  }
  return (
    <>
      {artifacts.length ? (
        <Panel title="Run an action">
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
            <select className={inputCls} value={artifactId} onChange={(e) => setArtifactId(Number(e.target.value))} aria-label="Artifact">{artifacts.map((a) => <option key={a.id} value={a.id}>{a.runeName} · ${a.symbol}</option>)}</select>
            <select className={inputCls} value={action} onChange={(e) => setAction(e.target.value)} aria-label="Action">
              <option value="market-digest">market-digest</option>
              <option value="lifecycle-recap">lifecycle-recap</option>
              <option value="buyback">buyback (not allowlisted)</option>
            </select>
            <Btn disabled={busy} onClick={run}>Run</Btn>
          </div>
          <p className="mt-3 font-mono text-[11px] text-fg-3">Try the buyback option to watch the policy refuse it. Refusals are logged the same as successes.</p>
        </Panel>
      ) : null}
      <Panel title="Audit log" meta="append-only">
        {log.length ? (
          <ul className="divide-y divide-line">
            {log.map((r) => (
              <li key={r.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-3 font-mono text-[12px]">
                  <span><span className={r.status === "done" ? "text-pos" : "text-neg"}>{r.status}</span> · {r.action}</span>
                  <span className="text-fg-3">{timeAgo(r.createdAt)}</span>
                </div>
                <p className="mt-1 text-[14px] leading-[1.6] text-fg-2">{(r.output as { text?: string } | null)?.text ?? r.reason}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-mono text-[12px] leading-[1.7] text-fg-3">Every call writes a row here: policy version, action, input, output or refusal reason, timestamp.</p>
        )}
      </Panel>
    </>
  );
}
