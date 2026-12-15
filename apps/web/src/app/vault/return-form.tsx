"use client";

import { useState } from "react";
import { parseUnits, type Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { Btn, Field, inputCls, Panel, TxLine } from "@/components/ui";
import { network } from "@/config/networks";
import { C, tokenAbi } from "@/lib/contracts";
import { useTx } from "@/lib/use-tx";

export function ReturnForm({ mirrors }: { mirrors: { token: string; symbol: string; decimals: number }[] }) {
  const { address } = useAccount();
  const { state, send } = useTx();
  const [token, setToken] = useState(mirrors[0]?.token ?? "");
  const [amount, setAmount] = useState("");
  const [btc, setBtc] = useState("");
  const m = mirrors.find((x) => x.token === token);
  const allowance = useReadContract({ address: token as Address, abi: tokenAbi, functionName: "allowance", args: [address!, C?.vault.address!], query: { enabled: Boolean(address && m && C) } });
  if (!mirrors.length || !C) return null;
  let raw = 0n;
  try {
    raw = m && amount ? parseUnits(amount, m.decimals) : 0n;
  } catch {
    raw = 0n;
  }
  const needsApprove = raw > 0n && ((allowance.data as bigint | undefined) ?? 0n) < raw;
  const btcOk = network.bitcoinNetwork === "signet" ? /^tb1[02-9ac-hj-np-z]{8,87}$/.test(btc) : /^bc1[02-9ac-hj-np-z]{8,87}$/.test(btc);
  return (
    <Panel title="Return to Bitcoin" meta="burned when the operator fulfils">
      <div className="grid gap-3 md:grid-cols-[160px_1fr]">
        <Field label="Mirror"><select className={inputCls} value={token} onChange={(e) => setToken(e.target.value)}>{mirrors.map((x) => <option key={x.token} value={x.token}>${x.symbol}</option>)}</select></Field>
        <Field label="Amount"><input className={`${inputCls} font-mono`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} /></Field>
        <div className="md:col-span-2"><Field label="Bitcoin address" hint="Taproot or segwit; the Rune lands here"><input className={`${inputCls} font-mono text-[13px]`} value={btc} onChange={(e) => setBtc(e.target.value.trim())} placeholder={network.bitcoinNetwork === "signet" ? "tb1p…" : "bc1p…"} /></Field></div>
      </div>
      <Btn className="mt-4" disabled={!address || raw === 0n || !btcOk} onClick={async () => {
        if (needsApprove) { await send({ address: token as Address, abi: tokenAbi, functionName: "approve", args: [C!.vault.address, raw] }); allowance.refetch(); }
        else await send({ ...C!.vault, functionName: "requestReturn", args: [token, raw, btc] });
      }}>{needsApprove ? `Approve ${m?.symbol}` : "Request return"}</Btn>
      <p className="mt-3 font-mono text-[11px] text-fg-3">Not fulfilled in 3 days? cancelReturn gives the tokens back.</p>
      <TxLine state={state} />
    </Panel>
  );
}
