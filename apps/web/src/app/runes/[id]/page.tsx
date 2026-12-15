import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { formatEther } from "viem";
import { BatchPanel } from "@/components/rune/batch-panel";
import { CreatorActions } from "@/components/rune/creator-actions";
import { Passport } from "@/components/rune/passport";
import { PriceChart } from "@/components/rune/price-chart";
import { RewardsPanel } from "@/components/rune/rewards-panel";
import { TradeTerminal } from "@/components/rune/trade-terminal";
import { Panel, Shell } from "@/components/ui";
import { explorerAddress, explorerTx, network } from "@/config/networks";
import { fmtEth, fmtNum, fmtPrice, fmtUnits, shortAddr, shortHash, spotPriceWei, timeAgo } from "@/lib/format";
import { C, deployed } from "@/lib/contracts";
import { platformFeeBps, receiptProof } from "@/server/proofs";
import { getBatch, getHolders, getMarket, getPassport, getRewardRounds, getTrades } from "@/server/queries";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await getPassport(id).catch(() => null) : null;
  return { title: p ? `${p.runeName} · $${p.symbol}` : "Rune" };
}

export default async function RunePage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const p = await getPassport(id);
  if (!p) notFound();
  const [m, trades, holders, batch, rounds, proof, feeBps] = await Promise.all([getMarket(id), getTrades(id, 50), getHolders(id, 50), getBatch(id), getRewardRounds(id), receiptProof(network.chainId, id, p.creator, p.events), platformFeeBps()]);

  const curve = m ? (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between font-mono text-[13px]">
        <span className="text-fg-3">Curve position</span>
        <span className="tnum">{fmtNum((1 - Number(BigInt(m.tokenReserve)) / Number(BigInt(m.supply))) * 100, 3)}% of supply sold</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(1, (1 - Number(BigInt(m.tokenReserve)) / Number(BigInt(m.supply))) * 100)}%` }} /></div>
      <p className="font-mono text-[12px] leading-[1.7] text-fg-3">Candles draw from the first indexed trade. Spot now {fmtPrice(spotPriceWei(BigInt(m.ethReserve), BigInt(m.tokenReserve), m.divisibility) / 1e18)} ETH per {m.symbol}, from {fmtEth(m.ethReserve)} ETH against {fmtUnits(m.tokenReserve, m.divisibility)} {m.symbol}.</p>
    </div>
  ) : null;

  return (
    <Shell>
      <nav className="mb-6 font-mono text-[12px] text-fg-3"><Link href="/runes" className="hover:text-fg">Markets</Link> / {p.runeName}</nav>
      <div className="grid gap-6 xl:grid-cols-[400px_minmax(0,1fr)_360px]">
        <div className="order-1 space-y-6">
          <Passport p={p} proof={proof} />
        </div>
        <div className="order-3 min-w-0 space-y-6 xl:order-2">
          {m ? (
            <>
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-line bg-line md:grid-cols-4">
                {[
                  ["Price", `${fmtPrice(spotPriceWei(BigInt(m.ethReserve), BigInt(m.tokenReserve), m.divisibility) / 1e18)} ETH`],
                  ["Market cap", `${fmtNum((spotPriceWei(BigInt(m.ethReserve), BigInt(m.tokenReserve), m.divisibility) / 1e18) * Number(formatEther(BigInt(m.supply) * 10n ** BigInt(18 - m.divisibility))), 4)} ETH`],
                  ["Liquidity", `${fmtEth(m.realEth)} ETH`],
                  ["Volume", BigInt(m.volumeEth) > 0n ? `${fmtEth(m.volumeEth)} ETH` : `${m.feeBps / 100}% fee`],
                ].map(([k, v]) => (
                  <div key={k} className="bg-surface px-5 py-4"><dt className="text-[13px] text-fg-3">{k}</dt><dd className="mt-1 font-mono text-[18px] tnum">{v}</dd></div>
                ))}
              </dl>
              <PriceChart id={id} fallback={curve} />
              <Panel title="Trades" meta={`${m.tradeCount} total`}>
                {trades.length ? (
                  <div className="-mx-5 -my-5 max-h-[520px] overflow-auto">
                    <table className="w-full min-w-[560px] text-[13px]">
                      <thead className="sticky top-0 bg-surface"><tr className="border-b border-line font-mono text-[12px] text-fg-3"><th className="px-5 py-2.5 text-left font-normal">Side</th><th className="px-3 text-right font-normal">ETH</th><th className="px-3 text-right font-normal">{m.symbol}</th><th className="px-3 text-left font-normal">Wallet</th><th className="px-5 text-right font-normal">Tx</th></tr></thead>
                      <tbody className="divide-y divide-line font-mono tnum">
                        {trades.map((t) => (
                          <tr key={t.id}>
                            <td className={`px-5 py-2.5 ${t.isBuy ? "text-pos" : "text-neg"}`}>{t.isBuy ? "Buy" : "Sell"}</td>
                            <td className="px-3 text-right">{fmtEth(t.ethAmount, 5)}</td>
                            <td className="px-3 text-right">{fmtUnits(t.tokenAmount, t.divisibility)}</td>
                            <td className="px-3"><a className="hover:text-accent-ink" href={explorerAddress(t.trader)} target="_blank" rel="noreferrer">{shortAddr(t.trader)}</a></td>
                            <td className="px-5 text-right text-fg-3"><a className="hover:text-accent-ink" href={explorerTx(t.txHash)} target="_blank" rel="noreferrer">{timeAgo(t.timestamp)}</a></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="font-mono text-[12px] text-fg-3">The curve is open. The first fill lands here and flips the state to Flowing.</p>
                )}
              </Panel>
              {holders.length ? (
                <Panel title="Holders" meta={`${m.holders} ${m.holders === 1 ? "wallet" : "wallets"}`}>
                  <ul className="space-y-2.5">
                    {holders.slice(0, 20).map((h, i) => {
                      const pct = (Number(BigInt(h.balance)) / Number(BigInt(m.supply))) * 100;
                      return (
                        <li key={h.address} className="grid grid-cols-[24px_1fr_auto] items-center gap-3 font-mono text-[13px] tnum">
                          <span className="text-fg-3">{i + 1}</span>
                          <span className="min-w-0">
                            <a href={explorerAddress(h.address)} target="_blank" rel="noreferrer" className="hover:text-accent-ink">{shortAddr(h.address)}</a>
                            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-raised"><span className="block h-full bg-accent/70" style={{ width: `${Math.max(0.5, pct)}%` }} /></span>
                          </span>
                          <span>{fmtNum(pct, 3)}%</span>
                        </li>
                      );
                    })}
                  </ul>
                </Panel>
              ) : null}
            </>
          ) : (
            <Panel title="Next step">
              <p className="text-[15px] leading-[1.6] text-fg-2">This artifact is {p.state}. The market opens after the runestone verifies with {p.etch ? `${p.etch.confirmations} confirmations so far` : "its reveal txid anchored"}.</p>
              <Link href={`/launch?id=${p.id}`} className="mt-4 inline-flex h-11 items-center rounded-[10px] bg-accent px-5 text-[15px] font-medium text-on-accent transition-[transform,background-color] duration-150 hover:bg-accent/90 active:scale-[0.97]">Continue in Launch</Link>
            </Panel>
          )}
        </div>
        <aside className="order-2 space-y-6 xl:order-3">
          {m && deployed ? (
            <>
              {batch ? <BatchPanel artifactId={id} symbol={m.symbol} decimals={m.divisibility} b={batch} /> : null}
              <TradeTerminal m={m} />
              <Panel title="Market Charter" meta="locked at launch">
                <dl className="space-y-2 font-mono text-[13px]">
                  <div className="flex justify-between"><dt className="text-fg-3">Creator fee</dt><dd>{m.feeBps / 100}%</dd></div>
                  <div className="flex justify-between"><dt className="text-fg-3">Platform fee</dt><dd>{C ? <a href={`${explorerAddress(C.launchpad.address)}?tab=contract`} target="_blank" rel="noreferrer" title="PLATFORM_FEE_BPS, read live from RuneLaunchpad" className="hover:text-accent-ink">{feeBps ?? 0}% · PLATFORM_FEE_BPS</a> : "0%"}</dd></div>
                  <div className="flex justify-between"><dt className="text-fg-3">Holder reward share</dt><dd>{m.rewardShareBps / 100}% of fee</dd></div>
                  <div className="flex justify-between"><dt className="text-fg-3">Mode</dt><dd>{m.native ? "Native ledger" : "Mirror token"}</dd></div>
                  <div className="flex justify-between"><dt className="text-fg-3">Launch tx</dt><dd><a href={explorerTx(m.launchTx)} target="_blank" rel="noreferrer" className="hover:text-accent-ink">{shortHash(m.launchTx)}</a></dd></div>
                </dl>
                <div className="mt-4"><CreatorActions artifactId={id} creator={m.creator} /></div>
              </Panel>
              <RewardsPanel rounds={rounds} rewardShareBps={m.rewardShareBps} />
            </>
          ) : null}
        </aside>
      </div>
    </Shell>
  );
}
