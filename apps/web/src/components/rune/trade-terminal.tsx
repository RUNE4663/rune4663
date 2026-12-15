"use client";

import { useState } from "react";
import { formatUnits, parseEther, parseUnits, type Address } from "viem";
import { useAccount, useBalance, useReadContract } from "wagmi";
import { Btn, inputCls, TxLine } from "@/components/ui";
import { C, tokenAbi } from "@/lib/contracts";
import { fmtNum } from "@/lib/format";
import { useTx } from "@/lib/use-tx";
import type { MarketView } from "@/server/queries";
import { WalletButton } from "@/components/connect-button";

const SLIPPAGES = [50, 100, 300] as const;

export function TradeTerminal({ m }: { m: MarketView }) {
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amount, setAmount] = useState("");
  const [slip, setSlip] = useState<number>(100);
  const { address } = useAccount();
  const { state, send } = useTx();
  const token = m.token as Address;
  const id = BigInt(m.artifactId);
  const opensAt = new Date(m.tradingOpensAt).getTime();
  const notYet = Date.now() < opensAt;

  let raw = 0n;
  try {
    raw = amount ? (side === "buy" ? parseEther(amount) : parseUnits(amount, m.divisibility)) : 0n;
  } catch {
    raw = 0n;
  }

  const eth = useBalance({ address, query: { enabled: Boolean(address) } });
  const tokBal = useReadContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [address!], query: { enabled: Boolean(address) && !m.native } });
  const nativeBal = useReadContract({ ...C!.launchpad, functionName: "nativeBalance", args: [id, address!], query: { enabled: Boolean(address) && m.native } });
  const allowance = useReadContract({ address: token, abi: tokenAbi, functionName: "allowance", args: [address!, C!.launchpad.address], query: { enabled: Boolean(address) && !m.native && side === "sell" } });
  const quote = useReadContract({ ...C!.launchpad, functionName: side === "buy" ? "quoteBuy" : "quoteSell", args: [id, raw], query: { enabled: raw > 0n } });

  const [out, fee] = (quote.data as readonly [bigint, bigint] | undefined) ?? [0n, 0n];
  const minOut = (out * BigInt(10_000 - slip)) / 10_000n;
  const held = (m.native ? (nativeBal.data as bigint | undefined) : (tokBal.data as bigint | undefined)) ?? 0n;
  const spot = Number(BigInt(m.ethReserve)) / Number(BigInt(m.tokenReserve));
  const execPrice = raw > 0n && out > 0n ? (side === "buy" ? Number(raw) / Number(out) : Number(out) / Number(raw)) : 0;
  const impact = execPrice && spot ? Math.abs(execPrice / spot - 1) * 100 : 0;
  const needsApprove = side === "sell" && !m.native && raw > 0n && ((allowance.data as bigint | undefined) ?? 0n) < raw;
  const fmtOut = side === "buy" ? fmtNum(Number(formatUnits(out, m.divisibility)), 6) : fmtNum(Number(formatUnits(out, 18)), 6);

  async function go() {
    if (side === "buy") {
      const rc = await send({ ...C!.launchpad, functionName: "buy", args: [id, minOut], value: raw });
      if (rc) setAmount("");
    } else if (needsApprove) {
      await send({ address: token, abi: tokenAbi, functionName: "approve", args: [C!.launchpad.address, raw] });
      allowance.refetch();
    } else {
      const rc = await send({ ...C!.launchpad, functionName: "sell", args: [id, raw, minOut] });
      if (rc) setAmount("");
    }
    eth.refetch();
    tokBal.refetch();
    nativeBal.refetch();
  }

  return (
    <section className="rounded-[16px] border border-line bg-surface">
      <div className="grid grid-cols-2 gap-1 border-b border-line p-1.5" role="tablist">
        {(["buy", "sell"] as const).map((s) => (
          <button key={s} role="tab" aria-selected={side === s} onClick={() => { setSide(s); setAmount(""); }} className={`h-10 rounded-[10px] text-[15px] font-medium capitalize transition-colors duration-150 ${side === s ? (s === "buy" ? "bg-pos/15 text-pos" : "bg-neg/15 text-neg") : "text-fg-3 hover:text-fg"}`}>{s}</button>
        ))}
      </div>
      <div className="space-y-4 p-5">
        <div>
          <div className="flex items-baseline justify-between text-[13px] text-fg-2">
            <span>{side === "buy" ? "You pay" : "You sell"}</span>
            {address ? (
              <button type="button" className="font-mono text-[12px] text-fg-3 hover:text-fg" onClick={() => setAmount(side === "buy" ? formatUnits(((eth.data?.value ?? 0n) * 95n) / 100n, 18) : formatUnits(held, m.divisibility))}>
                {side === "buy" ? `${fmtNum(Number(formatUnits(eth.data?.value ?? 0n, 18)), 5)} ETH` : `${fmtNum(Number(formatUnits(held, m.divisibility)), 6)} ${m.symbol}`} · max
              </button>
            ) : null}
          </div>
          <div className="relative mt-1.5">
            <input inputMode="decimal" placeholder="0.0" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} className={`${inputCls} h-14 pr-24 font-mono text-[20px] tnum`} aria-label="Amount" />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 font-mono text-[13px] text-fg-3">{side === "buy" ? "ETH" : m.symbol}</span>
          </div>
          {side === "buy" ? (
            <div className="mt-2 flex gap-2">
              {["0.001", "0.01", "0.05", "0.1"].map((v) => (
                <button key={v} type="button" onClick={() => setAmount(v)} className="h-7 rounded-[6px] border border-line px-2 font-mono text-[12px] text-fg-2 transition-colors duration-150 hover:bg-raised">{v}</button>
              ))}
            </div>
          ) : null}
        </div>
        <dl className="space-y-2 rounded-[10px] bg-raised p-4 font-mono text-[12px]">
          <div className="flex justify-between"><dt className="text-fg-3">You receive</dt><dd className="text-[14px] text-fg tnum">{raw > 0n && out > 0n ? `${fmtOut} ${side === "buy" ? m.symbol : "ETH"}` : "Enter an amount"}</dd></div>
          {raw > 0n && out > 0n ? (
            <>
              <div className="flex justify-between"><dt className="text-fg-3">Minimum after {slip / 100}% slippage</dt><dd className="tnum">{side === "buy" ? fmtNum(Number(formatUnits(minOut, m.divisibility)), 6) : fmtNum(Number(formatUnits(minOut, 18)), 6)}</dd></div>
              <div className="flex justify-between"><dt className="text-fg-3">Price impact</dt><dd className={`tnum ${impact > 5 ? "text-neg" : ""}`}>{fmtNum(impact, 3)}%</dd></div>
              <div className="flex justify-between"><dt className="text-fg-3">Creator fee {m.feeBps / 100}% · platform 0%</dt><dd className="tnum">{fmtNum(Number(formatUnits(fee, 18)), 4)} ETH</dd></div>
            </>
          ) : null}
        </dl>
        <div className="flex items-center gap-2">
          <span className="text-[13px] text-fg-3">Slippage</span>
          {SLIPPAGES.map((s) => (
            <button key={s} type="button" onClick={() => setSlip(s)} className={`h-7 rounded-[6px] px-2 font-mono text-[12px] transition-colors duration-150 ${slip === s ? "bg-fg text-bg" : "border border-line text-fg-2 hover:bg-raised"}`}>{s / 100}%</button>
          ))}
        </div>
        {address ? (
          <Btn className="w-full" disabled={notYet || raw === 0n || out === 0n || state.status === "signing" || state.status === "pending"} onClick={go}>
            {notYet ? `Opens ${new Date(opensAt).toLocaleTimeString()}` : needsApprove ? `Approve ${m.symbol}` : side === "buy" ? `Buy ${m.symbol}` : `Sell ${m.symbol}`}
          </Btn>
        ) : (
          <div className="[&>button]:w-full"><WalletButton size="lg" /></div>
        )}
        <TxLine state={state} />
        {Date.now() < new Date(m.antiSnipeEnds).getTime() && !notYet ? (
          <p className="font-mono text-[12px] text-fg-3">Anti-snipe window: max {fmtNum(Number(formatUnits(BigInt(m.antiSnipeMaxEth), 18)))} ETH per buy until {new Date(m.antiSnipeEnds).toLocaleTimeString()}</p>
        ) : null}
      </div>
    </section>
  );
}
