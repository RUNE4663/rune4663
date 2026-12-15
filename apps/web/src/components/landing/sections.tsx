import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { explorerAddress, network } from "@/config/networks";
import { C } from "@/lib/contracts";
import { fmtEth, fmtNum } from "@/lib/format";
import { CurveSim } from "./curve-sim";
import { LifecycleTrack } from "./lifecycle-track";
import { ContractRegistry } from "./contract-registry";

type Stats = { artifacts: number; markets: number; trades: number; holders: number; volumeWei: string } | null;

function Note({ children }: { children: React.ReactNode }) {
  return <p className="border-l border-line-strong pl-3 font-mono text-[12px] leading-[1.7] text-fg-3">{children}</p>;
}

/** Live figures only when they exist; before the first launch the strip shows protocol constants instead. */
export function StatStrip({ stats }: { stats: Stats }) {
  const live = stats
    ? [
        stats.artifacts > 0 && { k: "Origin Passports", v: fmtNum(stats.artifacts) },
        stats.markets > 0 && { k: "Markets open", v: fmtNum(stats.markets) },
        BigInt(stats.volumeWei) > 0n && { k: "Volume", v: `${fmtEth(stats.volumeWei)} ETH` },
        stats.holders > 0 && { k: "Holders", v: fmtNum(stats.holders) },
      ].filter(Boolean)
    : [];
  const items = (live.length >= 2 ? live : [
    { k: "Platform fee", v: "0%" },
    { k: "Creator fee cap", v: "1%" },
    { k: "Bitcoin confirmations", v: String(network.bitcoinConfirmations) },
    { k: "Chain", v: String(network.chainId) },
  ]) as { k: string; v: string }[];
  return (
    <dl className="mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line md:grid-cols-4">
      {items.map((s) => (
        <div key={s.k} className="bg-surface/85 px-5 py-4 backdrop-blur">
          <dt className="text-[13px] text-fg-3">{s.k}</dt>
          <dd className="mt-1 font-mono text-[22px] tnum">{s.v}</dd>
        </div>
      ))}
    </dl>
  );
}

const STEPS = [
  { n: "01", t: "Etch it on Bitcoin", d: "Commit and reveal from your own Bitcoin wallet. The launch page hands you the exact runestone fields. Name, divisibility and supply are fixed at the runestone." },
  { n: "02", t: "Anchor the txid", d: "Pin the reveal transaction to your Draft. The tracker decodes the runestone and counts confirmations until the name matches byte for byte." },
  { n: "03", t: "Open the curve", d: "A fixed-supply mirror clones in, the Market Charter locks, and the first ETH can buy. Optional Blind Batch keeps bots out of block one." },
];

export function LaunchSection() {
  return (
    <section id="launch" className="mx-auto max-w-[1440px] px-5 py-20 md:px-8 md:py-28">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
        <div>
          <p className="font-mono text-[13px] text-accent-ink">Launch a Rune</p>
          <h2 className="mt-3 text-[32px] font-medium leading-[1.1] tracking-[-0.02em] md:text-[44px]">The etching is the launch. We just give it a market.</h2>
          <ol className="mt-10 space-y-8">
            {STEPS.map((s) => (
              <li key={s.n} className="grid grid-cols-[44px_1fr] gap-4">
                <span className="font-mono text-[13px] text-fg-3">{s.n}</span>
                <div>
                  <p className="text-[18px] font-medium">{s.t}</p>
                  <p className="mt-2 text-[15px] leading-[1.6] text-fg-2">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link href="/launch" className="group mt-10 inline-flex h-11 items-center gap-2 rounded-[10px] bg-accent px-5 text-[15px] font-medium text-on-accent transition-[transform,background-color] duration-150 hover:bg-accent/90 active:scale-[0.97]">
            Start a Draft
            <ArrowRight size={18} strokeWidth={1.5} className="transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>
        </div>
        <div className="space-y-4">
          <CurveSim virtualEth={0.5} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Note>Mirror tokens are EIP-1167 clones with no mint path. Supply is set once in initialize and can only go down through burn.</Note>
            <Note>Anti-snipe window: up to 600 seconds with a per-wallet ETH cap, enforced in RuneLaunchpad, not in this page.</Note>
          </div>
        </div>
      </div>
    </section>
  );
}

const CHARTER = [
  { k: "Platform fee", v: "0%", d: "PLATFORM_FEE_BPS is a constant in the verified RuneLaunchpad. Nothing routes to us.", src: true },
  { k: "Creator fee", v: "≤ 1%", d: "Set at launch, locked for the life of the market." },
  { k: "Dev buy", v: "≤ 10%", d: "Capped in the contract, disabled when a Blind Batch runs." },
  { k: "Holder rewards", v: "Merkle rounds", d: "A share of creator fees, paid by hold time with a per-wallet cap." },
];

export function ProtocolSection() {
  return (
    <section id="protocol" className="border-y border-line bg-band/35 dark:bg-band">
      <div className="mx-auto max-w-[1440px] px-5 py-20 md:px-8 md:py-28">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
          <div>
            <p className="font-mono text-[13px] text-accent-ink">Protocol</p>
            <h2 className="mt-3 text-[32px] font-medium leading-[1.1] tracking-[-0.02em] md:text-[44px]">Six runes. One receipt chain from Bitcoin to your wallet.</h2>
          </div>
          <p className="text-[16px] leading-[1.6] text-fg-2 lg:pb-2">Every state change hashes into the last one. Pull any artifact&apos;s receipt and replay it against the chain: if a step was skipped or forged, the hash breaks.</p>
        </div>
        <div className="mt-10"><LifecycleTrack /></div>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CHARTER.map((c) => (
            <div key={c.k} className="rounded-[14px] border border-line bg-surface p-5">
              <dt className="text-[13px] text-fg-3">{c.k}</dt>
              <dd className="mt-1 font-mono text-[24px] tnum">{c.v}</dd>
              <dd className="mt-2 text-[14px] leading-[1.5] text-fg-2">{c.d}</dd>
              {"src" in c && C ? <dd className="mt-2"><a href={`${explorerAddress(C.launchpad.address)}?tab=contract`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[12px] text-fg-3 hover:text-accent-ink">Read the source <ArrowUpRight size={12} strokeWidth={1.5} /></a></dd> : null}
            </div>
          ))}
        </dl>
        <div className="mt-16 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h3 className="text-[22px] font-medium">Contract registry</h3>
            <p className="mt-1 text-[15px] text-fg-2">Every address the site talks to, with its source on the explorer.</p>
          </div>
          <Link href="/developers" className="inline-flex items-center gap-1.5 font-mono text-[13px] text-fg-2 hover:text-accent-ink">Read API <ArrowUpRight size={14} strokeWidth={1.5} /></Link>
        </div>
        <div className="mt-6"><ContractRegistry /></div>
      </div>
    </section>
  );
}

const VERSIONS = [
  {
    v: "V1", rune: "ᚠᛁᚱᛊᛏᛚᛁᚷᚺᛏ", name: "First Light", line: "One artifact, one proof loop",
    items: ["Origin Passport with Rune ID, etch tx and receipts", "Signet commit–reveal tracker", "Fixed-supply mirror on an ETH curve", "Buy and sell terminal with min-out and impact", "Portfolio and activity console"],
  },
  {
    v: "V2", rune: "ᛒᛚᛁᚾᛞᛟᛈᛖᚾᛁᚾᚷ", name: "Blind Opening", line: "Fair launch without a dossier",
    items: ["Blind Batch: sealed bids, one clearing price", "Origin Pass: Groth16 membership with nullifiers", "Mirror Vault with burn-on-return", "Holder reward rounds", "Public read API"],
  },
  {
    v: "V3", rune: "ᚨᚠᛏᛖᚱᛁᛗᚨᚷᛖᚹᚨᚢᛚᛏ", name: "Afterimage Vault", line: "Permanence and a private exit",
    items: ["PQ Vault: ML-DSA withdrawals, ML-KEM recovery", "Native Mode ledger, no mirror token", "Artifact Editions seeded by Bitcoin blocks", "Narrative Agent under a written policy", "SDK for third-party markets"],
  },
];

export function RoadmapSection() {
  return (
    <section id="roadmap" className="mx-auto max-w-[1440px] px-5 py-20 md:px-8 md:py-28">
      <p className="font-mono text-[13px] text-accent-ink">Roadmap</p>
      <h2 className="mt-3 max-w-[760px] text-[32px] font-medium leading-[1.1] tracking-[-0.02em] md:text-[44px]">Three versions, all live on {network.key === "testnet" ? "testnet" : "Robinhood Chain"}.</h2>
      <div className="mt-12 grid gap-4 lg:grid-cols-3">
        {VERSIONS.map((r) => (
          <article key={r.v} className="group flex flex-col rounded-[16px] border border-line bg-surface p-6 transition-colors duration-150 hover:border-accent/40">
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-[13px] text-fg-3">{r.v}.0</span>
              <span className="font-mono text-[12px] text-pos">Live on {network.key}</span>
            </div>
            <p className="mt-6 break-all font-rune text-[22px] leading-[1.3] text-accent-ink">{r.rune}</p>
            <p className="mt-2 text-[22px] font-medium">{r.name}</p>
            <p className="mt-1 text-[15px] text-fg-2">{r.line}</p>
            <ul className="mt-6 space-y-2.5 border-t border-line pt-5">
              {r.items.map((i) => (
                <li key={i} className="grid grid-cols-[16px_1fr] gap-2 text-[14px] leading-[1.5] text-fg-2">
                  <span className="mt-[9px] h-px w-2.5 bg-accent" aria-hidden />
                  {i}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}

const NAV = [
  ["Markets", "/runes"], ["Launch", "/launch"], ["Origin Pass", "/pass"], ["Vault", "/vault"], ["Editions", "/editions"], ["Portfolio", "/portfolio"], ["API", "/developers"], ["Labs", "/labs"],
] as const;

export function CtaFooter() {
  const ca = process.env.NEXT_PUBLIC_TOKEN_CA;
  return (
    <footer className="relative overflow-hidden bg-[#140e0a] text-[#f2e8db]">
      <div className="mx-auto max-w-[1440px] px-5 pt-20 md:px-8 md:pt-28">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <p className="max-w-[560px] text-[24px] font-medium leading-[1.25] md:text-[32px]">Your Rune already exists on Bitcoin. Give it a market that can prove it.</p>
          <Link href="/launch" className="group inline-flex h-12 items-center gap-2 rounded-[10px] bg-[#f59b2f] px-5 text-[15px] font-medium text-[#1e1207] transition-[transform,background-color] duration-150 hover:bg-[#f7ab52] active:scale-[0.97]">
            Launch a Rune <ArrowRight size={18} strokeWidth={1.5} className="transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>
        </div>
        <p aria-hidden className="mt-16 select-none whitespace-nowrap text-center text-[18vw] font-semibold leading-[0.78] tracking-[-0.05em] text-[#f59b2f] md:text-[19vw]">RUNE4663</p>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto grid max-w-[1440px] gap-6 px-5 py-8 md:grid-cols-[1fr_auto] md:items-center md:px-8">
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-[#b6a593]">
            {NAV.map(([l, h]) => <Link key={h} href={h} className="hover:text-[#f2e8db]">{l}</Link>)}
            <a href="https://x.com/rune4663" target="_blank" rel="noreferrer" className="hover:text-[#f2e8db]">X</a>
          </nav>
          <p className="font-mono text-[12px] text-[#93816e]">
            {ca ? <>$RUNE4663 CA {ca}</> : <>$RUNE4663</>} · {network.chainName}
          </p>
        </div>
      </div>
    </footer>
  );
}
