import { ArrowUpRight, Check } from "lucide-react";
import { explorerAddress, network } from "@/config/networks";
import { shortAddr } from "@/lib/format";
import { contractRegistry, CONTRACT_INFO } from "@/server/registry";

export async function ContractRegistry() {
  const rows = await contractRegistry().catch(() => []);
  if (!rows.length) {
    return (
      <ul className="divide-y divide-line rounded-[16px] border border-line bg-surface">
        {CONTRACT_INFO.map((c) => (
          <li key={c.key} className="grid gap-1 px-5 py-4 md:grid-cols-[220px_1fr_80px] md:items-center">
            <span className="font-mono text-[13px]">{c.name}</span>
            <span className="text-[14px] text-fg-2">{c.role}</span>
            <span className="font-mono text-[12px] text-fg-3 md:text-right">{c.version}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="overflow-hidden rounded-[16px] border border-line bg-surface">
      <div className="hidden grid-cols-[200px_1fr_150px_150px_110px] gap-4 border-b border-line px-5 py-3 font-mono text-[12px] text-fg-3 lg:grid">
        <span>Contract</span><span>Function</span><span>Address</span><span>Implementation</span><span className="text-right">Explorer</span>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((c) => (
          <li key={c.key} className="grid gap-2 px-5 py-4 lg:grid-cols-[200px_1fr_150px_150px_110px] lg:items-center lg:gap-4">
            <span className="flex items-center gap-2 font-mono text-[13px]">
              {c.name}
              <span className="rounded-[4px] border border-line px-1.5 text-[11px] text-fg-3">{c.version}</span>
            </span>
            <span className="text-[14px] text-fg-2">{c.role} <span className="text-fg-3">· {c.kind}</span></span>
            <a href={explorerAddress(c.address)} target="_blank" rel="noreferrer" className="font-mono text-[13px] text-fg hover:text-accent-ink">{shortAddr(c.address)}</a>
            <span className="font-mono text-[13px] text-fg-2">
              {c.implementation ? <a href={explorerAddress(c.implementation)} target="_blank" rel="noreferrer" className="hover:text-accent-ink">{shortAddr(c.implementation)}</a> : <span className="text-fg-3">{c.kind}</span>}
            </span>
            <a href={`${explorerAddress(c.address)}?tab=contract`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-mono text-[12px] text-fg-2 hover:text-accent-ink lg:justify-end">
              {c.verified ? <><Check size={14} strokeWidth={1.5} className="text-pos" /> Verified</> : "Source"}
              <ArrowUpRight size={14} strokeWidth={1.5} />
            </a>
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-5 py-3 font-mono text-[12px] text-fg-3">{network.chainName} · chain {network.chainId} · UUPS proxies, implementations locked with _disableInitializers</p>
    </div>
  );
}
