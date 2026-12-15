"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { decodeEventLog, parseEther } from "viem";
import { useAccount } from "wagmi";
import { Check, Copy } from "lucide-react";
import { WalletButton } from "@/components/connect-button";
import { RuneTag } from "@/components/rune-tag";
import { Btn, Field, inputCls, Panel, TxLine } from "@/components/ui";
import { network, bitcoinTx } from "@/config/networks";
import { C } from "@/lib/contracts";
import { STATES, type State } from "@/lib/lifecycle";
import { useTx } from "@/lib/use-tx";

type PassportLite = { id: number; runeName: string; symbol: string; divisibility: number; supply: string; state: State; etchTxid: string | null; creator: string; etch: { confirmations: number; matches: boolean; detail: string } | null };

const spaced = (name: string) => name.replace(/[^A-Z]/g, "");

function Step({ n, title, hint, done, active, children }: { n: number; title: string; hint?: string; done: boolean; active: boolean; children: React.ReactNode }) {
  return (
    <li className={`rounded-[16px] border bg-surface transition-colors duration-150 ${active ? "border-accent/50" : "border-line"}`}>
      <div className="flex items-center gap-3 px-5 py-4">
        <span className={`grid size-7 place-items-center rounded-full font-mono text-[12px] ${done ? "bg-pos/15 text-pos" : active ? "bg-accent text-on-accent" : "bg-raised text-fg-3"}`}>{done ? <Check size={14} strokeWidth={2} /> : n}</span>
        <div className="min-w-0">
          <h2 className={`text-[17px] font-medium ${active || done ? "text-fg" : "text-fg-2"}`}>{title}</h2>
          {!active && hint ? <p className="mt-0.5 font-mono text-[12px] text-fg-3">{hint}</p> : null}
        </div>
      </div>
      {active ? <div className="border-t border-line p-5">{children}</div> : null}
    </li>
  );
}

function CopyRow({ k, v }: { k: string; v: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 py-2 font-mono text-[13px]">
      <span className="text-fg-3">{k}</span>
      <button type="button" onClick={() => { navigator.clipboard.writeText(v); setOk(true); setTimeout(() => setOk(false), 1200); }} className="inline-flex min-w-0 items-center gap-2 truncate hover:text-accent-ink">
        <span className="truncate">{v}</span>{ok ? <Check size={14} strokeWidth={1.5} /> : <Copy size={14} strokeWidth={1.5} />}
      </button>
    </div>
  );
}

export function LaunchFlow() {
  const router = useRouter();
  const search = useSearchParams();
  const { address } = useAccount();
  const [artifactId, setArtifactId] = useState<number | null>(() => (search.get("id") ? Number(search.get("id")) : null));
  useEffect(() => {
    if (artifactId) router.replace(`/launch?id=${artifactId}`, { scroll: false });
  }, [artifactId, router]);

  const passport = useQuery({
    queryKey: ["passport", artifactId],
    enabled: artifactId != null,
    refetchInterval: 8000,
    queryFn: async () => {
      const r = await fetch(`/api/v1/passport/${artifactId}`);
      return r.ok ? ((await r.json()).data as PassportLite) : null;
    },
  });
  const p = passport.data;
  const stateIdx = p ? STATES.indexOf(p.state) : -1;

  if (!C) return <p className="mt-8 font-mono text-[13px] text-fg-3">Contracts load with the {network.key} deployment.</p>;
  return (
    <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <ol className="space-y-3">
        <Step n={1} title="Write the Draft" hint="name, ticker, supply, divisibility, art and links → createDraft" done={stateIdx >= 0} active={stateIdx < 0}>
          {address ? (
            <DraftForm onDrafted={setArtifactId} />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-[15px] text-fg-2">Connect the wallet that will own the Draft. Only the creator anchors and launches, and creator fees route here.</p>
              <WalletButton size="lg" />
            </div>
          )}
        </Step>
        <Step n={2} title="Etch on Bitcoin and anchor the txid" hint="reveal from your Bitcoin wallet, paste the txid → anchor" done={stateIdx >= 1} active={stateIdx === 0 && Boolean(address)}>{p ? <AnchorStep p={p} onDone={() => passport.refetch()} /> : null}</Step>
        <Step n={3} title="Verification" hint={`runestone decoded, name matched, ${network.bitcoinConfirmations} confirmations → verify`} done={stateIdx >= 2} active={stateIdx === 1}>{p ? <VerifyStep p={p} /> : null}</Step>
        <Step n={4} title="Open the market" hint="lock the Charter, optional Blind Batch or dev buy → launch" done={stateIdx >= 3} active={stateIdx === 2 && Boolean(address)}>{p ? <OpenStep p={p} onDone={() => router.push(`/runes/${p.id}`)} /> : null}</Step>
      </ol>
      <aside className="space-y-4">
        {p ? (
          <Panel title={p.runeName} meta={`#${p.id}`}>
            <RuneTag state={p.state} size="md" />
            <p className="mt-3 font-mono text-[12px] text-fg-3">${p.symbol} · {BigInt(p.supply).toLocaleString("en-US")} supply · {p.divisibility} decimals</p>
            {stateIdx >= 3 ? <a href={`/runes/${p.id}`} className="mt-4 inline-block text-[14px] text-accent-ink hover:underline">Open the market page</a> : null}
          </Panel>
        ) : null}
        <Panel title="What lands on-chain">
          <ul className="space-y-2 font-mono text-[12px] leading-[1.6] text-fg-3">
            <li>createDraft → ArtifactDrafted, receipt #1</li>
            <li>anchor → StateChanged(Draft→Anchored)</li>
            <li>verify → Rune ID written by the attestor</li>
            <li>launch → clone + MarketLaunched + Charter</li>
          </ul>
        </Panel>
      </aside>
    </div>
  );
}

function DraftForm({ onDrafted }: { onDrafted: (id: number) => void }) {
  const { state, send } = useTx();
  const [f, setF] = useState({ name: "", symbol: "ᚱ", divisibility: "0", supply: "", description: "", website: "", x: "", telegram: "" });
  const [logo, setLogo] = useState<File | null>(null);
  const [banner, setBanner] = useState<File | null>(null);
  const [err, setErr] = useState("");
  const name = spaced(f.name.toUpperCase());
  const valid = name.length >= 1 && name.length <= 28 && /^\d+$/.test(f.supply) && BigInt(f.supply || "0") > 0n && f.description.trim().length > 0 && new TextEncoder().encode(f.symbol).length <= 16;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    setErr("");
    const fd = new FormData();
    for (const k of ["description", "website", "x", "telegram"] as const) fd.set(k, f[k]);
    if (logo) fd.set("logo", logo);
    if (banner) fd.set("banner", banner);
    const r = await fetch("/api/metadata", { method: "POST", body: fd });
    const j = await r.json();
    if (!r.ok) return setErr(j.error?.message ?? "Upload failed");
    const rc = await send({ ...C!.registry, functionName: "createDraft", args: [name, f.symbol, Number(f.divisibility), BigInt(f.supply), j.data.uri] });
    if (!rc) return;
    for (const log of rc.logs) {
      try {
        const d = decodeEventLog({ abi: C!.registry.abi, data: log.data, topics: log.topics });
        if (d.eventName === "ArtifactDrafted") return onDrafted(Number((d.args as { id: bigint }).id));
      } catch {
        /* other contracts' logs */
      }
    }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label="Rune name" hint={`A–Z only, up to 28 letters · stored as ${name || "…"}`}><input className={`${inputCls} font-mono uppercase`} value={f.name} onChange={set("name")} placeholder="UNCOMMON•GOODS" /></Field>
      <Field label="Symbol" hint="One character is the Runes convention"><input className={inputCls} value={f.symbol} onChange={set("symbol")} maxLength={8} /></Field>
      <Field label="Supply" hint="Whole units, premine plus mint cap × amount"><input className={`${inputCls} font-mono`} inputMode="numeric" value={f.supply} onChange={(e) => setF({ ...f, supply: e.target.value.replace(/\D/g, "") })} placeholder="21000000" /></Field>
      <Field label="Divisibility" hint="Decimal places, 0 to 18"><select className={inputCls} value={f.divisibility} onChange={set("divisibility")}>{Array.from({ length: 19 }, (_, i) => <option key={i} value={i}>{i}</option>)}</select></Field>
      <div className="md:col-span-2"><Field label="Description"><textarea className={`${inputCls} h-24 py-3`} maxLength={600} value={f.description} onChange={set("description")} placeholder="What this Rune is about, in your words" /></Field></div>
      <Field label="Website"><input className={inputCls} value={f.website} onChange={set("website")} placeholder="https://" /></Field>
      <Field label="X"><input className={inputCls} value={f.x} onChange={set("x")} placeholder="@handle" /></Field>
      <Field label="Telegram"><input className={inputCls} value={f.telegram} onChange={set("telegram")} placeholder="@group" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Logo" hint="PNG, JPG, GIF, WebP · 300 KB"><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} className="w-full text-[12px] text-fg-2 file:mr-2 file:rounded-[6px] file:border-0 file:bg-raised file:px-2 file:py-1.5 file:text-fg" /></Field>
        <Field label="Banner" hint="700 KB"><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e) => setBanner(e.target.files?.[0] ?? null)} className="w-full text-[12px] text-fg-2 file:mr-2 file:rounded-[6px] file:border-0 file:bg-raised file:px-2 file:py-1.5 file:text-fg" /></Field>
      </div>
      <div className="md:col-span-2">
        <Btn disabled={!valid || state.status === "signing" || state.status === "pending"} onClick={submit}>Sign the Draft</Btn>
        {err ? <p className="mt-3 font-mono text-[12px] text-neg">{err}</p> : null}
        <TxLine state={state} />
      </div>
    </div>
  );
}

function AnchorStep({ p, onDone }: { p: PassportLite; onDone: () => void }) {
  const { state, send } = useTx();
  const [txid, setTxid] = useState("");
  const ok = /^[0-9a-f]{64}$/.test(txid);
  const rawSupply = useMemo(() => (BigInt(p.supply) * 10n ** BigInt(p.divisibility)).toString(), [p]);
  const check = useQuery({
    queryKey: ["etch", txid],
    enabled: ok,
    queryFn: async () => {
      const r = await fetch("/api/etch/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ txid, name: p.runeName, divisibility: p.divisibility, supply: rawSupply }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message ?? "check failed");
      return j.data as { found: boolean; confirmations: number; runestoneName: string | null; matches: boolean; detail: string };
    },
  });
  return (
    <div className="space-y-5">
      <div className="rounded-[10px] border border-line bg-raised px-4 py-2">
        <p className="pt-1 text-[13px] text-fg-2">Etch these exact values from a Bitcoin {network.bitcoinNetwork === "signet" ? "Signet" : "mainnet"} wallet (ord, UniSat, Xverse). Premine all of it, or set mint terms whose cap × amount adds to the same supply.</p>
        <CopyRow k="Rune" v={p.runeName} />
        <CopyRow k="Divisibility" v={String(p.divisibility)} />
        <CopyRow k="Symbol" v={p.symbol} />
        <CopyRow k="Supply (base units)" v={rawSupply} />
      </div>
      <Field label="Reveal transaction id" hint="64 hex characters, as the explorer shows it">
        <input className={`${inputCls} font-mono text-[13px]`} value={txid} onChange={(e) => setTxid(e.target.value.trim().toLowerCase())} placeholder="a1b2…" />
      </Field>
      {ok && check.data ? (
        <p className={`font-mono text-[12px] ${check.data.matches ? "text-pos" : "text-fg-2"}`}>
          {check.data.found ? `${check.data.runestoneName ?? "No runestone"} · ${check.data.confirmations} confirmations · ${check.data.detail}` : "Not seen yet on Bitcoin. Anchoring still works; the tracker keeps looking."}{" "}
          <a className="underline-offset-2 hover:underline" href={bitcoinTx(txid)} target="_blank" rel="noreferrer">view</a>
        </p>
      ) : null}
      {check.error ? <p className="font-mono text-[12px] text-neg">{(check.error as Error).message}</p> : null}
      <Btn disabled={!ok || (check.data?.found === true && !check.data.matches)} onClick={async () => { if (await send({ ...C!.registry, functionName: "anchor", args: [BigInt(p.id), `0x${txid}`] })) onDone(); }}>Anchor txid</Btn>
      <TxLine state={state} />
    </div>
  );
}

function VerifyStep({ p }: { p: PassportLite }) {
  const conf = p.etch?.confirmations ?? 0;
  const pct = Math.min(100, (conf / network.bitcoinConfirmations) * 100);
  return (
    <div>
      <div className="flex items-baseline justify-between font-mono text-[13px]">
        <span>{conf} of {network.bitcoinConfirmations} Bitcoin confirmations</span>
        <span className="text-fg-3">checks every minute</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(4, pct)}%` }} /></div>
      <p className="mt-3 font-mono text-[12px] text-fg-3">{p.etch?.detail || "The tracker has the txid and is waiting for the reveal to confirm."}</p>
      <p className="mt-2 text-[14px] text-fg-2">Leave this page open or come back later. The attestor signs verify() once the runestone matches and confirmations reach the target.</p>
    </div>
  );
}

function OpenStep({ p, onDone }: { p: PassportLite; onDone: () => void }) {
  const { state, send } = useTx();
  const [c, setC] = useState({ fee: "1", reward: "30", snipeSec: "300", snipeEth: "0.05", native: false, batch: false, batchMin: "30", pass: false, dev: "" });
  const set = (k: keyof typeof c) => (e: React.ChangeEvent<HTMLInputElement>) => setC({ ...c, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const charter = {
    feeBps: Math.round(Number(c.fee) * 100),
    rewardShareBps: Math.round(Number(c.reward) * 100),
    antiSnipeSeconds: Number(c.snipeSec),
    antiSnipeMaxEth: parseEther(c.snipeEth || "0"),
    native: c.native,
    batchSeconds: c.batch ? Number(c.batchMin) * 60 : 0,
    batchRequirePass: c.batch && c.pass,
  };
  const value = !c.batch && c.dev ? parseEther(c.dev) : 0n;
  const bad = charter.feeBps > 100 || charter.rewardShareBps > 10_000 || charter.antiSnipeSeconds > 600 || (charter.antiSnipeSeconds > 0 && charter.antiSnipeMaxEth === 0n) || (c.batch && (charter.batchSeconds < 300 || c.native));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label="Creator fee %" hint="0 to 1, locked forever"><input className={inputCls} inputMode="decimal" value={c.fee} onChange={set("fee")} /></Field>
      <Field label="Share of fee to holders %" hint="Paid through reward rounds"><input className={inputCls} inputMode="decimal" value={c.reward} onChange={set("reward")} /></Field>
      <Field label="Anti-snipe seconds" hint="0 to 600"><input className={inputCls} inputMode="numeric" value={c.snipeSec} onChange={set("snipeSec")} /></Field>
      <Field label="Max ETH per buy during it" hint="Also the Blind Batch wallet cap"><input className={inputCls} inputMode="decimal" value={c.snipeEth} onChange={set("snipeEth")} /></Field>
      <label className="flex items-center gap-3 text-[14px]"><input type="checkbox" checked={c.batch} onChange={set("batch")} className="size-4 accent-[var(--accent)]" /> Open with a Blind Batch</label>
      <label className="flex items-center gap-3 text-[14px]"><input type="checkbox" checked={c.native} onChange={set("native")} disabled={c.batch} className="size-4 accent-[var(--accent)]" /> Native Mode, no mirror token</label>
      {c.batch ? (
        <>
          <Field label="Batch length, minutes" hint="5 minutes to 3 days; commit is the first two thirds"><input className={inputCls} inputMode="numeric" value={c.batchMin} onChange={set("batchMin")} /></Field>
          <label className="flex items-center gap-3 self-end pb-3 text-[14px]"><input type="checkbox" checked={c.pass} onChange={set("pass")} className="size-4 accent-[var(--accent)]" /> Require an Origin Pass</label>
        </>
      ) : (
        <Field label="Dev buy, ETH" hint="Optional, capped at 10% of supply"><input className={inputCls} inputMode="decimal" value={c.dev} onChange={set("dev")} placeholder="0.01" /></Field>
      )}
      <div className="md:col-span-2">
        <Btn disabled={bad || state.status === "pending" || state.status === "signing"} onClick={async () => { if (await send({ ...C!.launchpad, functionName: "launch", args: [BigInt(p.id), charter, 0n], value })) onDone(); }}>Lock the Charter and open</Btn>
        <TxLine state={state} />
      </div>
    </div>
  );
}
