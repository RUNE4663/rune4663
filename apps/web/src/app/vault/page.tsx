import type { Metadata } from "next";
import { PageHead, Panel, Shell } from "@/components/ui";
import { bitcoinTx, explorerTx } from "@/config/networks";
import { fmtUnits, shortHash, timeAgo } from "@/lib/format";
import { vaultOverview } from "@/server/vault";
import { PqVault } from "./pq-vault";
import { ReturnForm } from "./return-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Vault" };

export default async function VaultPage() {
  const v = await vaultOverview().catch(() => ({ ledgers: [], returns: [], events: [] }));
  return (
    <Shell>
      <PageHead kicker="Vault" title="Every mirror unit, reconciled against Bitcoin">
        Mirror deposits release against a Bitcoin txid and vout, returns burn on fulfil, and the operator attests the Bitcoin reserve with the block height it read. The delta is public.
      </PageHead>
      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-6">
          <Panel title="Reconciliation" meta="RuneMirrorVault.ledgers + circulating()">
            {v.ledgers.length ? (
              <div className="-m-5 overflow-x-auto">
                <table className="w-full min-w-[640px] font-mono text-[13px] tnum">
                  <thead><tr className="border-b border-line text-[12px] text-fg-3"><th className="px-5 py-2.5 text-left font-normal">Mirror</th><th className="px-3 text-right font-normal">Circulating</th><th className="px-3 text-right font-normal">Vault inventory</th><th className="px-3 text-right font-normal">Burned</th><th className="px-3 text-right font-normal">BTC reserve</th><th className="px-5 text-right font-normal">Delta</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {v.ledgers.map((l) => {
                      const delta = BigInt(l.btcReserve) - BigInt(l.circulating);
                      return (
                        <tr key={l.token}>
                          <td className="px-5 py-3">${l.symbol}<span className="block text-[11px] text-fg-3">{l.runeName}</span></td>
                          <td className="px-3 text-right">{fmtUnits(l.circulating, l.decimals)}</td>
                          <td className="px-3 text-right">{BigInt(l.inventory) > 0n ? fmtUnits(l.inventory, l.decimals) : <span className="text-fg-3">awaiting deposits</span>}</td>
                          <td className="px-3 text-right">{BigInt(l.burned) > 0n ? fmtUnits(l.burned, l.decimals) : <span className="text-fg-3">no returns yet</span>}</td>
                          <td className="px-3 text-right">{l.btcHeight ? <>{fmtUnits(l.btcReserve, l.decimals)}<span className="block text-[11px] text-fg-3">block {l.btcHeight}</span></> : <span className="text-fg-3">first attestation pending</span>}</td>
                          <td className={`px-5 text-right ${l.btcHeight ? (delta >= 0n ? "text-pos" : "text-neg") : "text-fg-3"}`}>{l.btcHeight ? `${delta >= 0n ? "+" : ""}${fmtUnits(delta.toString(), l.decimals)}` : "after attest"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="font-mono text-[12px] leading-[1.7] text-fg-3">Each mirror market gets a row the moment it opens: circulating supply, vault inventory, burned on return, and the Bitcoin reserve the operator last attested.</p>
            )}
          </Panel>
          {v.events.length || v.returns.length ? (
            <Panel title="Vault history">
              <ul className="space-y-2.5 font-mono text-[12px]">
                {v.returns.map((r) => (
                  <li key={`r${r.id}`} className="flex justify-between gap-3"><span>Return #{r.id} · {r.status}</span>{r.btcTxid ? <a className="hover:text-accent-ink" href={bitcoinTx(r.btcTxid)} target="_blank" rel="noreferrer">{shortHash(r.btcTxid)}</a> : <a className="text-fg-3 hover:text-accent-ink" href={explorerTx(r.txHash)} target="_blank" rel="noreferrer">{timeAgo(r.createdAt)}</a>}</li>
                ))}
                {v.events.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3"><span>{e.kind}{e.btcHeight ? ` · block ${e.btcHeight}` : ""}</span><a className="text-fg-3 hover:text-accent-ink" href={explorerTx(e.txHash)} target="_blank" rel="noreferrer">{timeAgo(e.timestamp)}</a></li>
                ))}
              </ul>
            </Panel>
          ) : null}
          <ReturnForm mirrors={v.ledgers.map((l) => ({ token: l.token, symbol: l.symbol, decimals: l.decimals }))} />
        </div>
        <aside><PqVault /></aside>
      </div>
    </Shell>
  );
}
