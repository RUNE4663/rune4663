"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { WalletButton } from "@/components/connect-button";
import { RuneTag } from "@/components/rune-tag";
import { FirstOne, Panel } from "@/components/ui";
import { bitcoinTx, explorerTx } from "@/config/networks";
import { fmtEth, fmtNum, fmtUnits, spotPriceWei, timeAgo } from "@/lib/format";
import type { State } from "@/lib/lifecycle";

type Data = {
  holdings: { artifactId: number; runeName: string; symbol: string; divisibility: number; state: State; balance: string; ethReserve: string; tokenReserve: string; spentWei: string; receivedWei: string; native: boolean }[];
  trades: { id: string; artifactId: number; symbol: string; divisibility: number; isBuy: boolean; ethAmount: string; tokenAmount: string; txHash: string; timestamp: string }[];
  created: { id: number; runeName: string; symbol: string; state: State }[];
  returns: { id: number; amount: string; status: string; btcTxid: string | null; createdAt: string }[];
};

export function PortfolioView() {
  const { address } = useAccount();
  const q = useQuery({ queryKey: ["portfolio", address], enabled: Boolean(address), refetchInterval: 15_000, queryFn: async () => (await (await fetch(`/api/v1/portfolio/${address}`)).json()).data as Data });
  if (!address) return <div className="mt-8 rounded-[16px] border border-line bg-surface p-8 text-center"><p className="text-[18px] font-medium">Connect to load your positions</p><div className="mt-5 inline-block"><WalletButton size="lg" /></div></div>;
  const d = q.data;
  if (!d) return <div className="mt-8 h-64 animate-pulse rounded-[16px] bg-surface" aria-busy />;
  const value = d.holdings.reduce((s, h) => s + (Number(BigInt(h.balance)) / 10 ** h.divisibility) * (spotPriceWei(BigInt(h.ethReserve), BigInt(h.tokenReserve), h.divisibility) / 1e18), 0);
  const empty = !d.holdings.length && !d.created.length && !d.trades.length;
  if (empty) return <div className="mt-8"><FirstOne title="Nothing here yet, which is easy to fix" href="/runes" cta="Browse markets">Buy into a market or write a Draft. Positions show up the block they settle.</FirstOne></div>;
  return (
    <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-6">
        {d.holdings.length ? (
          <Panel title="Positions" meta={`${fmtNum(value, 5)} ETH at spot`}>
            <ul className="divide-y divide-line">
              {d.holdings.map((h) => {
                const px = spotPriceWei(BigInt(h.ethReserve), BigInt(h.tokenReserve), h.divisibility) / 1e18;
                const val = (Number(BigInt(h.balance)) / 10 ** h.divisibility) * px;
                const pnl = val + Number(BigInt(h.receivedWei)) / 1e18 - Number(BigInt(h.spentWei)) / 1e18;
                return (
                  <li key={h.artifactId} className="grid grid-cols-2 gap-3 py-3 first:pt-0 last:pb-0 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:items-center">
                    <Link href={`/runes/${h.artifactId}`} className="hover:text-accent-ink"><span className="block text-[15px]">{h.runeName}</span><span className="font-mono text-[12px] text-fg-3">${h.symbol}{h.native ? " · Native" : ""}</span></Link>
                    <span className="text-[13px]"><RuneTag state={h.state} /></span>
                    <span className="font-mono text-[13px] tnum md:text-right">{fmtUnits(h.balance, h.divisibility)}<span className="block text-[12px] text-fg-3">{fmtNum(val, 5)} ETH</span></span>
                    <span className={`font-mono text-[13px] tnum md:text-right ${pnl >= 0 ? "text-pos" : "text-neg"}`}>{pnl >= 0 ? "+" : ""}{fmtNum(pnl, 4)} ETH<span className="block text-[12px] text-fg-3">vs ETH spent</span></span>
                  </li>
                );
              })}
            </ul>
          </Panel>
        ) : null}
        {d.trades.length ? (
          <Panel title="Activity" meta={`${d.trades.length} trades`}>
            <ul className="space-y-2.5 font-mono text-[13px] tnum">
              {d.trades.slice(0, 40).map((t) => (
                <li key={t.id} className="grid grid-cols-[48px_1fr_auto] gap-3">
                  <span className={t.isBuy ? "text-pos" : "text-neg"}>{t.isBuy ? "Buy" : "Sell"}</span>
                  <span className="truncate">{fmtUnits(t.tokenAmount, t.divisibility)} {t.symbol} for {fmtEth(t.ethAmount, 5)} ETH</span>
                  <a className="text-fg-3 hover:text-accent-ink" href={explorerTx(t.txHash)} target="_blank" rel="noreferrer">{timeAgo(t.timestamp)}</a>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
      <aside className="space-y-6">
        {d.created.length ? (
          <Panel title="Your artifacts">
            <ul className="space-y-3">
              {d.created.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <Link href={c.state === "Draft" || c.state === "Anchored" || c.state === "Verified" ? `/launch?id=${c.id}` : `/runes/${c.id}`} className="min-w-0 truncate text-[14px] hover:text-accent-ink">{c.runeName}</Link>
                  <span className="text-[13px]"><RuneTag state={c.state} /></span>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
        {d.returns.length ? (
          <Panel title="Returns to Bitcoin">
            <ul className="space-y-2.5 font-mono text-[12px]">
              {d.returns.map((r) => (
                <li key={r.id} className="flex justify-between gap-3">
                  <span>#{r.id} · {r.status}</span>
                  {r.btcTxid ? <a className="hover:text-accent-ink" href={bitcoinTx(r.btcTxid)} target="_blank" rel="noreferrer">BTC tx</a> : <span className="text-fg-3">{timeAgo(r.createdAt)}</span>}
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </aside>
    </div>
  );
}
