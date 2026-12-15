import Link from "next/link";
import type { Metadata } from "next";
import { RuneTag } from "@/components/rune-tag";
import { FirstOne, PageHead, Panel, Shell } from "@/components/ui";
import { fmtEth, fmtNum, fmtPrice, spotPriceWei, timeAgo } from "@/lib/format";
import type { State } from "@/lib/lifecycle";
import { getLifecycleFeed, listArtifacts, listMarkets } from "@/server/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Markets" };

export default async function Markets() {
  const [markets, artifacts, feed] = await Promise.all([listMarkets().catch(() => []), listArtifacts(60).catch(() => []), getLifecycleFeed(20).catch(() => [])]);
  const pending = artifacts.filter((a) => a.state === "Draft" || a.state === "Anchored" || a.state === "Verified");
  return (
    <Shell>
      <PageHead kicker="Markets" title="Every Rune here was etched on Bitcoin first">
        Prices are ETH reserve over token reserve, straight from the curve. Click any market for its Origin Passport.
      </PageHead>
      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div>
          {markets.length ? (
            <div className="overflow-hidden rounded-[16px] border border-line bg-surface">
              <div className="hidden grid-cols-[minmax(0,1.6fr)_140px_1fr_1fr_90px_90px] gap-4 border-b border-line px-5 py-3 font-mono text-[12px] text-fg-3 md:grid">
                <span>Rune</span><span>State</span><span className="text-right">Price ETH</span><span className="text-right">Volume ETH</span><span className="text-right">Holders</span><span className="text-right">Trades</span>
              </div>
              <ul className="divide-y divide-line">
                {markets.map((m) => {
                  const price = spotPriceWei(BigInt(m.ethReserve), BigInt(m.tokenReserve), m.divisibility) / 1e18;
                  return (
                    <li key={m.artifactId}>
                      <Link href={`/runes/${m.artifactId}`} className="grid grid-cols-2 gap-3 px-5 py-4 transition-colors duration-150 hover:bg-raised md:grid-cols-[minmax(0,1.6fr)_140px_1fr_1fr_90px_90px] md:items-center md:gap-4">
                        <span className="col-span-2 min-w-0 md:col-span-1">
                          <span className="block truncate text-[15px] font-medium">{m.runeName}</span>
                          <span className="font-mono text-[12px] text-fg-3">${m.symbol}{m.runeId ? ` · ${m.runeId}` : ""}{m.native ? " · Native" : ""}</span>
                        </span>
                        <span className="text-[13px]"><RuneTag state={m.state as State} /></span>
                        <span className="text-right font-mono text-[14px] tnum">{fmtPrice(price)}</span>
                        <span className="hidden text-right font-mono text-[14px] tnum md:block">{BigInt(m.volumeEth) > 0n ? fmtEth(m.volumeEth) : "Opening"}</span>
                        <span className="hidden text-right font-mono text-[14px] tnum md:block">{m.holders || "First buy open"}</span>
                        <span className="hidden text-right font-mono text-[14px] tnum md:block">{m.tradeCount || "Fresh"}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <FirstOne title="The first market opens with your etching" href="/launch" cta="Launch a Rune">
              Etch on Signet, anchor the reveal txid, and the curve opens the moment the runestone verifies.
            </FirstOne>
          )}
          {pending.length ? (
            <Panel title="On the way" meta={`${pending.length} ${pending.length === 1 ? "artifact" : "artifacts"} before Open`} className="mt-6">
              <ul className="divide-y divide-line">
                {pending.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                    <Link href={`/runes/${a.id}`} className="min-w-0 hover:text-accent-ink">
                      <span className="block truncate text-[15px]">{a.runeName}</span>
                      <span className="font-mono text-[12px] text-fg-3">${a.symbol} · drafted {timeAgo(a.createdAt)}</span>
                    </Link>
                    <span className="text-[13px]"><RuneTag state={a.state as State} /></span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
        <aside className="space-y-4">
          <Panel title="Lifecycle feed" meta="indexed from RuneOriginRegistry">
            {feed.length ? (
              <ul className="space-y-3">
                {feed.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 text-[14px]">
                    <Link href={`/runes/${e.artifactId}`} className="min-w-0 truncate hover:text-accent-ink">{e.runeName}</Link>
                    <span className="flex shrink-0 items-center gap-3 text-[13px]"><RuneTag state={e.to as State} /><span className="font-mono text-[12px] text-fg-3">{timeAgo(e.timestamp)}</span></span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="font-mono text-[12px] leading-[1.7] text-fg-3">StateChanged(id, from, to, receipt, data) streams here the block it lands. Each line is one step of the receipt chain.</p>
            )}
          </Panel>
          <Panel title="How price is set">
            <p className="font-mono text-[12px] leading-[1.7] text-fg-2">tokensOut = R_t − (R_e × R_t) / (R_e + ethIn)</p>
            <p className="mt-2 text-[13px] leading-[1.6] text-fg-3">R_e starts at 0.5 ETH of virtual reserve so the first buyer never pays an empty-pool price. Fees come out of ETH before the curve sees it.</p>
          </Panel>
        </aside>
      </div>
    </Shell>
  );
}
