import { ArrowUpRight, Check, X } from "lucide-react";
import { RuneTag } from "@/components/rune-tag";
import { bitcoinTx, explorerAddress, explorerTx, network } from "@/config/networks";
import { shortAddr, shortHash, timeAgo } from "@/lib/format";
import { STATES, STATE_RUNE, type State } from "@/lib/lifecycle";
import type { ReceiptProof } from "@/server/proofs";
import type { Passport as P } from "@/server/queries";

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-3 py-2.5 text-[14px]">
      <dt className="text-fg-3">{k}</dt>
      <dd className="min-w-0 truncate font-mono text-[13px] text-fg">{children}</dd>
    </div>
  );
}
const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-accent-ink">{children}<ArrowUpRight size={12} strokeWidth={1.5} /></a>
);

/** The moment of the page: a carved passport card holding every proof for one artifact. */
export function Passport({ p, proof }: { p: P; proof?: ReceiptProof | null }) {
  const reached = STATES.indexOf(p.state as State);
  return (
    <article className="relative overflow-hidden rounded-[20px] border border-line-strong bg-surface">
      <div className="relative bg-[#1a120c] px-6 pb-6 pt-5 text-[#f2e8db]">
        <div className="absolute inset-0 opacity-50" style={{ background: "radial-gradient(120% 80% at 100% 0%, rgb(236 138 36 / 0.45), transparent 60%)" }} aria-hidden />
        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[12px] text-[#b6a593]">Origin Passport · #{p.id}</p>
            <h1 className="mt-2 break-words text-[28px] font-medium leading-[1.1] tracking-[-0.01em] md:text-[34px]">
              {/* The etched name keeps its • spacers once the runestone is decoded; they double as line-break points. */}
              {(p.etch?.matches && p.etch.runestoneName ? p.etch.runestoneName : p.runeName).split("•").map((part, i) => (
                <span key={i}>{i > 0 ? <>•<wbr /></> : null}{part}</span>
              ))}
            </h1>
            <p className="mt-1 font-mono text-[14px] text-[#f7ab52]">${p.symbol}{p.runeId ? ` · Rune ID ${p.runeId}` : ""}</p>
          </div>
          <span className="grid size-16 shrink-0 place-items-center rounded-[14px] border border-[#f59b2f]/40 bg-[#f59b2f]/15 font-rune text-[36px] text-[#f7ab52]" aria-hidden>
            {STATE_RUNE[p.state as State].glyph}
          </span>
        </div>
        <ol className="relative mt-6 grid grid-cols-6 gap-1.5" aria-label="Lifecycle progress">
          {STATES.map((s, i) => (
            <li key={s} title={s} className={`h-1.5 rounded-full ${i <= reached ? "bg-[#f59b2f]" : "bg-white/12"}`} />
          ))}
        </ol>
      </div>
      {p.meta ? (
        <div className="border-b border-line px-6 py-4">
          {p.meta.banner ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.meta.banner} alt="" className="mb-4 aspect-[3/1] w-full rounded-[10px] object-cover" />
          ) : null}
          <div className="flex gap-3">
            {p.meta.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.meta.logo} alt={`${p.runeName} logo`} className="size-12 shrink-0 rounded-[10px] object-cover" />
            ) : null}
            <p className="text-[14px] leading-[1.6] text-fg-2">{p.meta.description}</p>
          </div>
          {p.meta.website || p.meta.x || p.meta.telegram ? (
            <div className="mt-3 flex flex-wrap gap-4 font-mono text-[12px]">
              {p.meta.website ? <Ext href={p.meta.website}>{p.meta.website.replace(/^https:\/\//, "")}</Ext> : null}
              {p.meta.x ? <Ext href={`https://x.com/${p.meta.x}`}>@{p.meta.x}</Ext> : null}
              {p.meta.telegram ? <Ext href={`https://t.me/${p.meta.telegram}`}>t.me/{p.meta.telegram}</Ext> : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <dl className="divide-y divide-line px-6 py-2">
        <Row k="State"><RuneTag state={p.state as State} /></Row>
        <Row k="Supply">{BigInt(p.supply).toLocaleString("en-US")} <span className="text-fg-3">· div {p.divisibility}</span></Row>
        {p.etchTxid ? <Row k="Etching"><Ext href={bitcoinTx(p.etchTxid)}>{shortHash(p.etchTxid)}</Ext></Row> : null}
        {p.etch ? <Row k="Confirmations">{p.etch.confirmations} / {network.bitcoinConfirmations} {p.etch.matches ? <span className="text-pos">· runestone matches</span> : <span className="text-fg-3">· {p.etch.detail}</span>}</Row> : null}
        {p.token ? <Row k="Mirror"><Ext href={explorerAddress(p.token)}>{shortAddr(p.token)}</Ext></Row> : null}
        <Row k="Creator"><Ext href={explorerAddress(p.creator)}>{shortAddr(p.creator)}</Ext></Row>
        <Row k="Receipt"><span title={p.receipt}>{shortHash(p.receipt)}</span></Row>
      </dl>
      <div className="border-t border-line px-6 py-4">
        <p className="text-[13px] text-fg-3">Receipt chain</p>
        <ol className="mt-3 space-y-2.5">
          <li className="flex items-center justify-between gap-3 text-[13px]">
            <RuneTag state="Draft" />
            <span className="flex items-center gap-3 font-mono text-[12px] text-fg-3">{timeAgo(p.createdAt)} <Ext href={explorerTx(p.draftTx)}>{shortHash(p.draftTx)}</Ext></span>
          </li>
          {p.events.filter((e) => e.to !== "Draft").map((e) => (
            <li key={e.txHash + e.to} className="flex items-center justify-between gap-3 text-[13px]">
              <RuneTag state={e.to as State} />
              <span className="flex items-center gap-3 font-mono text-[12px] text-fg-3">{timeAgo(e.timestamp)} <Ext href={explorerTx(e.txHash)}>{shortHash(e.txHash)}</Ext></span>
            </li>
          ))}
        </ol>
        {proof ? (
          <div className="mt-4 rounded-[10px] border border-line bg-bg/60 px-3 py-2.5 font-mono text-[12px] leading-[1.6]">
            <p className="flex items-center gap-2 text-fg">
              {proof.allMatch && proof.headMatches !== false ? <Check size={14} strokeWidth={1.5} className="text-pos" /> : <X size={14} strokeWidth={1.5} className="text-neg" />}
              {proof.allMatch ? `Replayed ${proof.steps}/${proof.steps} receipts` : "Replay diverges from the indexed receipts"}
              {proof.headMatches ? " · head matches registry" : proof.headMatches === false ? " · head differs from registry" : ""}
            </p>
            <p className="mt-1 text-fg-3">keccak256(prev, id, state, data, L1 block) from the StateChanged logs, checked live against <span className="text-fg-2">artifact({p.id}).receipt</span></p>
          </div>
        ) : null}
      </div>
    </article>
  );
}
