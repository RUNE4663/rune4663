"use client";

import { useState } from "react";
import { formatEther, parseEther, parseUnits } from "viem";
import { useAccount } from "wagmi";
import { Btn, Field, inputCls, Panel, TxLine } from "@/components/ui";
import { C, tokenAbi } from "@/lib/contracts";
import { fmtNum } from "@/lib/format";
import { useTx } from "@/lib/use-tx";
import { useRouter } from "next/navigation";
import { useReadContract } from "wagmi";
import type { Address } from "viem";

export function EditionActions({ tokenId, owner, listingWei }: { tokenId: number; owner: string; listingWei: string | null }) {
  const { address } = useAccount();
  const { state, send } = useTx();
  const [price, setPrice] = useState("");
  const router = useRouter();
  if (!C) return null;
  const mine = address?.toLowerCase() === owner;
  const done = () => router.refresh();
  return (
    <div className="mt-2">
      {listingWei && !mine ? <Btn className="h-9 w-full text-[13px]" disabled={!address} onClick={async () => { if (await send({ ...C!.editions, functionName: "buy", args: [BigInt(tokenId)], value: BigInt(listingWei) })) done(); }}>Buy · {fmtNum(Number(formatEther(BigInt(listingWei))))} ETH</Btn> : null}
      {mine && !listingWei ? (
        <div className="flex gap-1.5">
          <input className={`${inputCls} h-9 text-[13px]`} placeholder="ETH" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))} />
          <Btn variant="quiet" className="h-9 px-3 text-[13px]" disabled={!price} onClick={async () => { if (await send({ ...C!.editions, functionName: "list", args: [BigInt(tokenId), parseEther(price)] })) done(); }}>List</Btn>
        </div>
      ) : null}
      {mine && listingWei ? <Btn variant="quiet" className="h-9 w-full text-[13px]" onClick={async () => { if (await send({ ...C!.editions, functionName: "unlist", args: [BigInt(tokenId)] })) done(); }}>Unlist · {fmtNum(Number(formatEther(BigInt(listingWei))))} ETH</Btn> : null}
      <TxLine state={state} />
    </div>
  );
}

type M = { id: number; name: string; symbol: string; creator: string; decimals: number };

function MintRow({ m }: { m: M }) {
  const { address } = useAccount();
  const { state, send } = useTx();
  const router = useRouter();
  const col = useReadContract({ ...C!.editions, functionName: "collections", args: [BigInt(m.id)] });
  const token = useReadContract({ ...C!.registry, functionName: "artifact", args: [BigInt(m.id)] });
  const tokenAddr = (token.data as { token: Address } | undefined)?.token;
  const allowance = useReadContract({ address: tokenAddr, abi: tokenAbi, functionName: "allowance", args: [address!, C!.editions.address], query: { enabled: Boolean(address && tokenAddr) } });
  const c = col.data as readonly [bigint, number, number, boolean] | undefined;
  if (!c?.[3]) return null;
  const needs = ((allowance.data as bigint | undefined) ?? 0n) < c[0];
  return (
    <li className="space-y-2 border-b border-line pb-3 last:border-0 last:pb-0">
      <div className="flex justify-between font-mono text-[13px]"><span>${m.symbol}</span><span className="text-fg-3">{c[2]} / {c[1]} minted</span></div>
      <Btn className="h-9 w-full text-[13px]" disabled={!address || c[2] >= c[1]} onClick={async () => {
        if (needs) { await send({ address: tokenAddr!, abi: tokenAbi, functionName: "approve", args: [C!.editions.address, c[0]] }); allowance.refetch(); return; }
        if (await send({ ...C!.editions, functionName: "mint", args: [BigInt(m.id)] })) { col.refetch(); router.refresh(); }
      }}>{needs ? `Approve ${fmtNum(Number(c[0]) / 10 ** m.decimals)} ${m.symbol}` : `Burn ${fmtNum(Number(c[0]) / 10 ** m.decimals)} ${m.symbol} to mint`}</Btn>
      <TxLine state={state} />
    </li>
  );
}

export function CollectionSetup({ markets }: { markets: M[] }) {
  const { address } = useAccount();
  const { state, send } = useTx();
  const mine = markets.filter((m) => m.creator === address?.toLowerCase());
  const [sel, setSel] = useState<number | null>(null);
  const [burn, setBurn] = useState("1000");
  const [max, setMax] = useState("100");
  const m = mine.find((x) => x.id === sel) ?? mine[0];
  if (!C) return null;
  return (
    <>
      <Panel title="Mint">
        <ul className="space-y-3">{markets.map((x) => <MintRow key={x.id} m={x} />)}</ul>
        <p className="mt-3 font-mono text-[11px] text-fg-3">Collections appear here once their creator opens them.</p>
      </Panel>
      {m ? (
        <Panel title="Open a collection" meta="creator only">
          <div className="space-y-3">
            <Field label="Rune"><select className={inputCls} value={m.id} onChange={(e) => setSel(Number(e.target.value))}>{mine.map((x) => <option key={x.id} value={x.id}>${x.symbol}</option>)}</select></Field>
            <Field label={`Burn per mint, ${m.symbol}`}><input className={inputCls} value={burn} onChange={(e) => setBurn(e.target.value.replace(/[^0-9.]/g, ""))} /></Field>
            <Field label="Max editions"><input className={inputCls} value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} /></Field>
            <Btn className="w-full" disabled={!burn || !max} onClick={() => send({ ...C!.editions, functionName: "configure", args: [BigInt(m.id), parseUnits(burn, m.decimals), Number(max)] })}>Open collection</Btn>
            <TxLine state={state} />
          </div>
        </Panel>
      ) : null}
    </>
  );
}
