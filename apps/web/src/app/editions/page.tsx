import type { Metadata } from "next";
import { db } from "@rune4663/db";
import { PageHead, Panel, Shell } from "@/components/ui";
import { explorerTx } from "@/config/networks";
import { fmtEth, shortAddr, timeAgo } from "@/lib/format";
import { EditionActions, CollectionSetup } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Artifact Editions" };

export default async function EditionsPage() {
  const [editions, events, markets, latest] = await Promise.all([
    db().edition.findMany({ orderBy: { tokenId: "desc" }, take: 60 }).catch(() => []),
    db().editionEvent.findMany({ orderBy: { timestamp: "desc" }, take: 30 }).catch(() => []),
    db().market.findMany({ where: { native: false }, include: { artifact: true } }).catch(() => []),
    db().btcBlock.findFirst({ orderBy: { height: "desc" } }).catch(() => null),
  ]);
  const names = new Map((await db().artifact.findMany({ where: { id: { in: [...new Set(editions.map((e) => e.artifactId))] } }, select: { id: true, runeName: true } }).catch(() => [])).map((a) => [a.id, a.runeName]));
  return (
    <Shell>
      <PageHead kicker="Artifact Editions" title="Burn mirror units, mint a stone the next Bitcoin block carves">
        Each edition takes its traits from the hash of a Bitcoin block that did not exist when you minted. Nobody, including us, knows the stone until the block lands.
      </PageHead>
      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div>
          {editions.length ? (
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-4">
              {editions.map((e) => (
                <li key={e.tokenId} className="overflow-hidden rounded-[16px] border border-line bg-surface">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/v1/editions/${e.tokenId}/image`} alt={`${names.get(e.artifactId)} edition ${e.serial}`} className="aspect-square w-full bg-[#120d0a]" loading="lazy" />
                  <div className="p-3">
                    <p className="truncate text-[14px] font-medium">{names.get(e.artifactId)} #{e.serial}</p>
                    <p className="font-mono text-[11px] text-fg-3">seed block {e.seedHeight.toString()} · {shortAddr(e.owner)}</p>
                    <EditionActions tokenId={e.tokenId} owner={e.owner} listingWei={e.listingWei?.toFixed(0) ?? null} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid gap-4 rounded-[16px] border border-line bg-surface p-6 md:grid-cols-[220px_1fr] md:items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/api/v1/editions/preview/image" alt="Edition preview" className="aspect-square w-full rounded-[12px] bg-[#120d0a]" />
              <div>
                <p className="text-[18px] font-medium">Stones are carved from block hashes</p>
                <p className="mt-2 text-[15px] leading-[1.6] text-fg-2">Glyph, stone, glow and cracks come from keccak(blockHash, tokenId). Creators open a collection for their Rune, holders burn a set amount to mint, and the operator posts the seed block once Bitcoin mines it.</p>
                <p className="mt-3 font-mono text-[12px] text-fg-3">24 Futhark glyphs · 6 stones · 4 glow levels · 1 to 5 cracks</p>
              </div>
            </div>
          )}
        </div>
        <aside className="space-y-4">
          <Panel title="Seed feed" meta={latest ? `block ${latest.height}` : "Bitcoin tip"}>
            {latest ? <p className="break-all font-mono text-[12px] text-fg-2">{latest.hash}</p> : <p className="font-mono text-[12px] leading-[1.7] text-fg-3">postBtcBlock(height, hash) starts the moment a collection opens and tracks the tip from then on.</p>}
          </Panel>
          {markets.length ? <CollectionSetup markets={markets.map((m) => ({ id: m.artifactId, name: m.artifact.runeName, symbol: m.artifact.symbol, creator: m.creator, decimals: m.artifact.divisibility }))} /> : null}
          {events.length ? (
            <Panel title="History">
              <ul className="space-y-2 font-mono text-[12px]">
                {events.map((ev) => (
                  <li key={ev.id} className="flex justify-between gap-3"><span>#{ev.tokenId} {ev.kind}{ev.priceWei ? ` · ${fmtEth(ev.priceWei.toFixed(0))} ETH` : ""}</span><a className="text-fg-3 hover:text-accent-ink" href={explorerTx(ev.txHash)} target="_blank" rel="noreferrer">{timeAgo(ev.timestamp)}</a></li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </aside>
      </div>
    </Shell>
  );
}
