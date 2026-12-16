"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAccount, useReadContract } from "wagmi";
import { Download, Upload } from "lucide-react";
import { WalletButton } from "@/components/connect-button";
import { Btn, Field, inputCls, Panel, TxLine } from "@/components/ui";
import { network } from "@/config/networks";
import { C } from "@/lib/contracts";
import { passMessage } from "@/lib/pass-message";
import { commitmentFor, importIdentity, loadIdentity, newIdentity, provePass, type PassIdentity } from "@/lib/pass-proof";
import { useTx } from "@/lib/use-tx";

declare global {
  interface Window {
    unisat?: { requestAccounts(): Promise<string[]>; signMessage(msg: string, type: "bip322-simple"): Promise<string> };
  }
}

export function PassFlow() {
  const [id, setId] = useState<PassIdentity | null>(null);
  const [btc, setBtc] = useState("");
  const [sig, setSig] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { address } = useAccount();
  const { state, send } = useTx();
  useEffect(() => setId(loadIdentity()), []);
  const commitment = id ? commitmentFor(id) : "";
  const message = commitment ? passMessage(network.bitcoinNetwork, commitment) : "";

  const tree = useQuery({
    queryKey: ["pass-tree"],
    enabled: Boolean(id),
    refetchInterval: 30_000,
    queryFn: async () => (await (await fetch("/api/pass/tree")).json()).data as { leaves: string[]; roots: { issuedCount: number }[] },
  });
  const index = tree.data?.leaves.indexOf(commitment) ?? -1;
  const inRoot = index >= 0 && index < (tree.data?.roots[0]?.issuedCount ?? 0);
  const scope = useReadContract({ ...C?.pass!, functionName: "scopeOf", args: [C?.pass.address!, 0n], query: { enabled: Boolean(C) && inRoot } });
  const signal = useReadContract({ ...C?.pass!, functionName: "signalOf", args: [address!], query: { enabled: Boolean(C) && inRoot && Boolean(address) } });

  async function signWithUnisat() {
    if (!window.unisat) return setMsg({ tone: "err", text: "UniSat not found. Paste a BIP-322 signature from any wallet instead." });
    const [a] = await window.unisat.requestAccounts();
    setBtc(a ?? "");
    setSig(await window.unisat.signMessage(message, "bip322-simple"));
  }
  async function issue() {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/pass/issue", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ btcAddress: btc.trim(), signature: sig.trim(), commitment }) });
    const j = await r.json();
    setBusy(false);
    setMsg(r.ok ? { tone: "ok", text: `Pass #${j.data.index} issued. ${j.data.note}.` } : { tone: "err", text: j.error.message });
    tree.refetch();
  }
  async function claim() {
    setBusy(true);
    try {
      const t = performance.now();
      const proof = await provePass(id!, scope.data as bigint, signal.data as bigint);
      setMsg({ tone: "ok", text: `Proof built in ${Math.round(performance.now() - t).toLocaleString("en-US")} ms in this browser. 256 bytes, nothing about your Bitcoin address inside.` });
      await send({ ...C!.pass, functionName: "claim", args: [proof] });
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "Proof failed" });
    }
    setBusy(false);
  }
  function backup() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(id)], { type: "application/json" }));
    a.download = `rune4663-origin-pass-${network.key}.json`;
    a.click();
  }

  return (
    <div className="space-y-4">
      <Panel title="1 · Your pass secret" meta="stays in this browser">
        {id ? (
          <div className="space-y-3">
            <p className="break-all font-mono text-[12px] text-fg-2"><span className="text-fg-3">commitment </span>{commitment}</p>
            <div className="flex flex-wrap gap-2">
              <Btn variant="quiet" onClick={backup}><Download size={16} strokeWidth={1.5} /> Back up secret</Btn>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Btn onClick={() => setId(newIdentity())}>Generate secret</Btn>
            <label className="btn btn-ghost cursor-pointer">
              <Upload size={16} strokeWidth={1.5} /> Restore backup
              <input type="file" accept="application/json" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) try { setId(importIdentity(await f.text())); } catch (er) { setMsg({ tone: "err", text: (er as Error).message }); } }} />
            </label>
          </div>
        )}
      </Panel>
      {id && index < 0 ? (
        <Panel title="2 · Sign with your Bitcoin wallet" meta={`BIP-322 · ${network.bitcoinNetwork === "signet" ? "Signet tb1…" : "mainnet bc1…"}`}>
          <pre className="whitespace-pre-wrap break-all rounded-[10px] bg-raised p-3 font-mono text-[12px] text-fg-2">{message}</pre>
          <div className="mt-4 grid gap-3">
            <Btn variant="quiet" onClick={signWithUnisat}>Sign with UniSat</Btn>
            <Field label="Bitcoin address"><input className={`${inputCls} font-mono text-[13px]`} value={btc} onChange={(e) => setBtc(e.target.value)} placeholder="tb1q…" /></Field>
            <Field label="Signature" hint="Base64 BIP-322 simple signature of the message above"><textarea className={`${inputCls} h-20 py-2 font-mono text-[12px]`} value={sig} onChange={(e) => setSig(e.target.value)} /></Field>
            <Btn disabled={!btc || !sig || busy} onClick={issue}>Issue my pass</Btn>
          </div>
        </Panel>
      ) : null}
      {id && index >= 0 ? (
        <Panel title="2 · Prove it on-chain" meta={inRoot ? "in the latest root" : "waiting for the next root"}>
          <p className="text-[15px] leading-[1.6] text-fg-2">{inRoot ? "Generate the proof here in your browser, then claim from any EVM wallet. Launches gated by Origin Pass use the same secret with their own scope, so one pass works once per launch." : "Your leaf is in the list. The issuer folds it into the next published root shortly."}</p>
          {inRoot ? (
            address ? <Btn className="mt-4" disabled={busy || !scope.data || !signal.data} onClick={claim}>{busy ? "Proving" : "Prove and claim"}</Btn> : <div className="mt-4"><WalletButton /></div>
          ) : null}
          <TxLine state={state} />
        </Panel>
      ) : null}
      {msg ? <p className={`font-mono text-[12px] ${msg.tone === "ok" ? "text-pos" : "text-neg"}`}>{msg.text}</p> : null}
    </div>
  );
}
