import type { Metadata } from "next";
import Link from "next/link";
import { PageHead, Panel, Shell } from "@/components/ui";
import { network } from "@/config/networks";
import { TryIt } from "./try-it";

export const metadata: Metadata = { title: "API" };

const ENDPOINTS = [
  ["GET", "/api/v1/markets", "Every market with reserves, price inputs, volume, holders and Charter"],
  ["GET", "/api/v1/markets/{id}", "One market"],
  ["GET", "/api/v1/markets/{id}/candles?interval=5m", "OHLC + volume from indexed trades; 1m 5m 15m 1h 4h 1d"],
  ["GET", "/api/v1/markets/{id}/trades", "Latest 100 fills"],
  ["GET", "/api/v1/markets/{id}/holders", "Top 100 holders with hold start time"],
  ["GET", "/api/v1/passport/{id}", "Origin Passport: Rune ID, etch tracking, full receipt chain"],
  ["GET", "/api/v1/activity", "Latest trades and lifecycle transitions across all markets"],
  ["GET", "/api/v1/portfolio/{address}", "Positions, trades, created artifacts, Bitcoin returns"],
  ["GET", "/api/v1/vault", "Mirror ledgers, circulating supply, reserve attestations"],
  ["GET", "/api/v1/contracts", "Contract registry with explorer verification status"],
  ["GET", "/api/v1/rewards/{round}/{address}", "Reward amount and Merkle proof for one holder"],
  ["GET", "/api/v1/editions/{tokenId}", "Edition metadata: traits from its Bitcoin seed block"],
  ["GET", "/api/v1/editions/{tokenId}/image", "Edition art as SVG"],
  ["GET", "/api/v1/agent", "Narrative Agent policy and its append-only audit log"],
  ["GET", "/api/v1/rates", "ETH/BTC for the satoshi display"],
  ["GET", "/api/pass/tree", "Origin Pass leaves and recent roots, for local proofs"],
  ["GET", "/api/health", "Database, RPC and indexer lag"],
] as const;

export default function Developers() {
  return (
    <Shell>
      <PageHead kicker="API" title="Read everything the site reads">
        No keys. JSON with a data envelope and an updated_at stamp. Cached a few seconds at the edge, so poll politely.
      </PageHead>
      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="overflow-hidden rounded-[16px] glass">
          <ul className="divide-y divide-line">
            {ENDPOINTS.map(([m, p, d]) => (
              <li key={p} className="grid gap-1 px-5 py-3.5 md:grid-cols-[48px_minmax(0,1.2fr)_1fr] md:items-center md:gap-4">
                <span className="font-mono text-[12px] text-pos">{m}</span>
                <code className="break-all font-mono text-[13px]">{p}</code>
                <span className="text-[13px] text-fg-2">{d}</span>
              </li>
            ))}
          </ul>
        </div>
        <aside className="space-y-4">
          <TryIt />
          <Panel title="SDK" meta="rune4663.mjs · ESM">
            <pre className="overflow-x-auto font-mono text-[12px] leading-[1.7] text-fg-2">{`import { Rune4663, runeLaunchpadAbi } from "${network.siteUrl}/sdk/rune4663.mjs";

const api = new Rune4663("${network.siteUrl}");
const markets = await api.markets();
const { candles } = await api.candles(1, "1h");`}</pre>
            <p className="mt-3 text-[13px] text-fg-3">One file, no dependencies: the typed read client plus every contract ABI as const, ready for viem and wagmi. Imports straight from the URL in browsers, Deno and Bun; for Node, <a href="/sdk/rune4663.mjs" download className="text-accent-ink hover:underline">download it</a> next to your script.</p>
          </Panel>
          <Panel title="Widget" meta="widget.js · web component">
            <pre className="overflow-x-auto font-mono text-[12px] leading-[1.7] text-fg-2">{`<script type="module" src="${network.siteUrl}/sdk/widget.js"></script>
<rune4663-market market="1"></rune4663-market>`}</pre>
            <p className="mt-3 text-[13px] text-fg-3">A live market card for any page: price, 1h sparkline, market cap, holders. Shadow DOM, so your CSS and ours never touch. Add <code className="font-mono">theme=&quot;light&quot;</code> for light pages. It only reads the public API.</p>
          </Panel>
          <Panel title="Chain">
            <dl className="space-y-1.5 font-mono text-[12px]">
              <div className="flex justify-between"><dt className="text-fg-3">Network</dt><dd>{network.chainName}</dd></div>
              <div className="flex justify-between"><dt className="text-fg-3">Chain ID</dt><dd>{network.chainId}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-fg-3">RPC</dt><dd className="truncate">{network.publicRpc}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-fg-3">Explorer</dt><dd className="truncate"><a className="hover:text-accent-ink" href={network.explorer} target="_blank" rel="noreferrer">{network.explorer.replace("https://", "")}</a></dd></div>
            </dl>
            <p className="mt-3 text-[13px] text-fg-3">Addresses live in the <Link href="/#protocol" className="text-accent-ink hover:underline">contract registry</Link>. Experimental tools are in <Link href="/labs" className="text-accent-ink hover:underline">Labs</Link>.</p>
          </Panel>
        </aside>
      </div>
    </Shell>
  );
}
