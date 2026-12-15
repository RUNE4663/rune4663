import Image from "next/image";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Bitcoin, Check, FileCheck2, Flame, Users } from "lucide-react";
import { formatUnits } from "viem";
import { RuneTag } from "@/components/rune-tag";
import { explorerAddress, explorerTx, network } from "@/config/networks";
import { C } from "@/lib/contracts";
import { fmtEth, fmtNum, fmtUnits, shortAddr, shortHash, spotPriceWei, timeAgo } from "@/lib/format";
import { STATE_RUNE, type State } from "@/lib/lifecycle";
import type { MarketView } from "@/server/queries";
import { ContractRegistry } from "./contract-registry";
import { CurveSim } from "./curve-sim";
import { LifecycleTrack } from "./lifecycle-track";
import { RuneAvatar } from "./rune-avatar";

type Stats = { artifacts: number; markets: number; trades: number; holders: number; volumeWei: string } | null;
type Trade = { id: string; artifactId: number; runeName: string; symbol: string; divisibility: number; isBuy: boolean; ethAmount: string; tokenAmount: string; txHash: string; timestamp: string };
type Step = { id: string; artifactId: number; runeName: string; to: string; txHash: string; timestamp: string };

function Head({ kicker, title, aside }: { kicker: string; title: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="kicker">{kicker}</p>
        <h2 className="t-h2 mt-3">{title}</h2>
      </div>
      {aside}
    </div>
  );
}

/** Live figures when the chain has them; before that, the constants that make the pitch. */
export function ProofStrip({ stats }: { stats: Stats }) {
  const live = stats && stats.artifacts > 0 && BigInt(stats.volumeWei) > 0n;
  const items = live
    ? [
        { icon: FileCheck2, v: fmtNum(stats.artifacts), k: "Origin Passports on chain", sub: "Verify every receipt", href: "/runes" },
        { icon: Flame, v: `${fmtEth(stats.volumeWei)} ETH`, k: "traded on RUNE4663", sub: `${fmtNum(stats.trades)} ${stats.trades === 1 ? "trade" : "trades"} so far`, href: "/runes" },
        { icon: Users, v: fmtNum(stats.holders), k: stats.holders === 1 ? "holder" : "holders", sub: `across ${fmtNum(stats.markets)} ${stats.markets === 1 ? "market" : "markets"}`, href: "/portfolio" },
        { icon: Check, v: "0%", k: "platform fee", sub: "A constant in RuneLaunchpad", href: C ? `${explorerAddress(C.launchpad.address)}?tab=contract` : "/docs#fees" },
      ]
    : [
        { icon: Check, v: "0%", k: "platform fee", sub: "A constant in RuneLaunchpad", href: "/docs#fees" },
        { icon: Flame, v: "≤ 1%", k: "creator fee cap", sub: "Locked in the Market Charter", href: "/docs#charter" },
        { icon: FileCheck2, v: String(network.bitcoinConfirmations), k: network.bitcoinConfirmations === 1 ? "Bitcoin confirmation to verify" : "Bitcoin confirmations to verify", sub: "Then the curve opens", href: "/docs#lifecycle" },
        { icon: Users, v: String(network.chainId), k: "Robinhood Chain ID", sub: network.chainName, href: "/docs#contracts" },
      ];
  return (
    <dl className="grid grid-cols-2 gap-3 pb-10 lg:grid-cols-4">
      {items.map((s) => {
        const ext = s.href.startsWith("http");
        return (
          <a key={s.k} href={s.href} target={ext ? "_blank" : undefined} rel={ext ? "noreferrer" : undefined} className="heat lift group block rounded-[18px] border border-line bg-surface/75 p-4 backdrop-blur-xl md:p-5">
            <dd className="flex items-center gap-2.5 text-accent-ink">
              <s.icon size={20} strokeWidth={1.75} aria-hidden />
              <span className="text-[26px] font-semibold leading-none tracking-[-0.03em] tnum md:text-[34px]">{s.v}</span>
            </dd>
            <dt className="mt-3 text-[14px] text-fg">{s.k}</dt>
            <p className="mt-1 inline-flex items-center gap-1 text-[12px] text-fg-3 transition-colors group-hover:text-fg-2">
              {s.sub} <ArrowRight size={12} strokeWidth={1.75} className="transition-transform duration-150 group-hover:translate-x-0.5" />
            </p>
          </a>
        );
      })}
    </dl>
  );
}

function card(m: MarketView) {
  const supply = BigInt(m.supply), reserve = BigInt(m.tokenReserve);
  const price = spotPriceWei(BigInt(m.ethReserve), reserve, m.divisibility) / 1e18;
  const whole = Number(formatUnits(supply, m.divisibility));
  const sold = supply > 0n ? Number(((supply - reserve) * 10000n) / supply) / 100 : 0;
  return { price, mcap: price * whole, whole, sold };
}

export function TopRunes({ markets }: { markets: MarketView[] }) {
  const top = [...markets].sort((a, b) => (BigInt(b.volumeEth) > BigInt(a.volumeEth) ? 1 : -1)).slice(0, 6);
  return (
    <section id="runes" className="wrap py-20 md:py-24">
      <Head
        kicker="Live now"
        title="Top Runes"
        aside={
          <Link href="/runes" className="group inline-flex items-center gap-1.5 text-[14px] text-fg-2 transition-colors hover:text-fg">
            All Runes <ArrowRight size={15} strokeWidth={1.75} className="transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>
        }
      />
      {top.length ? (
        <>
          <ul className="mt-8 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {top.map((m) => {
              const c = card(m);
              return (
                <li key={m.artifactId}>
                  <Link href={`/runes/${m.artifactId}`} className="heat lift group flex gap-4 rounded-[20px] border border-line bg-surface p-4">
                    <div className="relative size-[104px] shrink-0 overflow-hidden rounded-[14px]">
                      <RuneAvatar name={m.runeName} className="size-full transition-transform duration-500 ease-out group-hover:scale-[1.06]" />
                      <span className="absolute inset-x-1.5 bottom-1.5 rounded-full bg-black/55 py-0.5 text-center font-mono text-[10px] text-[#ffd9a0] backdrop-blur">{m.native ? "Native" : "Mirror"}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate text-[18px] font-semibold tracking-[-0.02em]">{m.runeName}</h3>
                        <span className="shrink-0 font-mono text-[11px] text-fg-3">{timeAgo(m.launchedAt)}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[13px]">
                        <span className="font-mono text-fg-2">${m.symbol}</span>
                        <RuneTag state={m.state as State} />
                      </div>
                      <p className="mt-2 line-clamp-2 text-[12.5px] leading-[1.45] text-fg-3">
                        {fmtNum(c.whole)} fixed supply · creator fee {m.feeBps / 100}% · {m.holders ? `${m.holders} ${m.holders === 1 ? "holder" : "holders"}` : "first buy open"}
                      </p>
                      <div className="mt-3 flex items-baseline justify-between gap-2 font-mono text-[12px]">
                        <span className="text-fg-3">
                          Market cap <span className="text-fg">{fmtNum(c.mcap, 4)} ETH</span>
                        </span>
                        <span className="text-fg-2">{c.sold >= 0.01 ? `${fmtNum(c.sold, 3)}% sold` : "curve open"}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                        <div className="h-full rounded-full bg-gradient-to-r from-accent-ink to-accent transition-[width] duration-700" style={{ width: `${Math.max(3, Math.min(100, c.sold))}%` }} />
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 font-mono text-[11px] text-fg-3">
                        <span>by {shortAddr(m.creator)}</span>
                        {m.runeId ? <span className="rounded-full bg-accent px-2 py-0.5 text-on-accent">Rune {m.runeId}</span> : null}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-8 flex justify-center">
            <Link href="/runes" className="btn btn-ghost group">
              View all {markets.length} {markets.length === 1 ? "Rune" : "Runes"} <ArrowRight size={16} strokeWidth={1.75} className="transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </>
      ) : (
        <div className="heat mt-8 rounded-[20px] border border-dashed border-line-strong bg-surface/60 p-10 text-center">
          <p className="t-h3">The first market opens with your etching</p>
          <p className="mx-auto mt-3 max-w-[460px] text-[15px] text-fg-2">Etch on Bitcoin, anchor the reveal txid, and the curve opens the moment the runestone verifies.</p>
          <Link href="/launch" className="btn btn-primary mt-6">Launch a Rune</Link>
        </div>
      )}
    </section>
  );
}

export function HappeningNow({ trades, steps }: { trades: Trade[]; steps: Step[] }) {
  const rows = [
    ...trades.map((t) => ({ key: `t${t.id}`, at: t.timestamp, tx: t.txHash, id: t.artifactId, kind: t.isBuy ? ("buy" as const) : ("sell" as const), t })),
    ...steps.map((s) => ({ key: `s${s.id}`, at: s.timestamp, tx: s.txHash, id: s.artifactId, kind: "step" as const, s })),
  ]
    .sort((a, b) => +new Date(b.at) - +new Date(a.at))
    .slice(0, 14);
  if (!rows.length) return null;
  return (
    <section id="activity" className="wrap pb-20 md:pb-24">
      <Head kicker="Live on RUNE4663" title="Happening now" aside={<p className="max-w-[340px] text-[13px] leading-[1.5] text-fg-3">Every line is a transaction on Robinhood Chain. Click one to check it on the explorer.</p>} />
      <ul className="mt-8 overflow-hidden rounded-[20px] border border-line bg-surface">
        {rows.map((r) => (
          <li key={r.key} className="border-b border-line last:border-0">
            <a href={explorerTx(r.tx)} target="_blank" rel="noreferrer" className="heat group grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-raised/60 md:grid-cols-[32px_minmax(0,1fr)_90px_110px] md:px-5">
              <span className={`grid size-8 place-items-center rounded-full ${r.kind === "buy" ? "bg-pos/15 text-pos" : r.kind === "sell" ? "bg-neg/15 text-neg" : "bg-accent/12 font-rune text-[15px] text-accent-ink"}`} aria-hidden>
                {r.kind === "step" ? STATE_RUNE[r.s.to as State]?.glyph : r.kind === "buy" ? <ArrowUpRight size={15} strokeWidth={2} /> : <ArrowDownRight size={15} strokeWidth={2} />}
              </span>
              <span className="min-w-0 truncate text-[14px]">
                {r.kind === "step" ? (
                  <>
                    <span className="font-semibold">{r.s.runeName}</span> <span className="text-fg-2">moved to</span> <span className="font-medium">{r.s.to}</span>
                    <span className="text-fg-3"> · {STATE_RUNE[r.s.to as State]?.meaning}</span>
                  </>
                ) : (
                  <>
                    <span className="text-fg-2">{r.kind === "buy" ? "Bought" : "Sold"}</span> <span className="font-mono">{fmtEth(r.t.ethAmount)} ETH</span> <span className="text-fg-2">of</span> <span className="font-semibold">{r.t.runeName}</span>
                    <span className="text-fg-3"> · {fmtUnits(r.t.tokenAmount, r.t.divisibility)} ${r.t.symbol}</span>
                  </>
                )}
              </span>
              <span className="font-mono text-[12px] text-fg-3 md:text-right">{timeAgo(r.at)}</span>
              <span className="hidden items-center justify-end gap-1 font-mono text-[12px] text-fg-3 transition-colors group-hover:text-accent-ink md:inline-flex">
                {shortHash(r.tx).slice(0, 10)} <ArrowUpRight size={12} strokeWidth={1.75} />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Row({ n, title, children, art }: { n: string; title: string; children: React.ReactNode; art: React.ReactNode }) {
  return (
    <div className="grid border-b border-line last:border-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="border-line p-5 md:border-r md:p-6">{art}</div>
      <div className="flex flex-col justify-center p-5 md:p-8">
        <p className="kicker">{n}</p>
        <h3 className="t-h3 mt-3">{title}</h3>
        <p className="mt-3 text-[14px] leading-[1.6] text-fg-3">{children}</p>
      </div>
    </div>
  );
}

export function HowItWorks({ sample }: { sample: MarketView | null }) {
  const name = sample?.runeName ?? "FIRST•LIGHT•RUNE";
  return (
    <section id="how" className="wrap py-20 md:py-28">
      <div className="grid gap-12 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:gap-16">
        <div className="xl:sticky xl:top-28 xl:self-start">
          <p className="kicker">How it works</p>
          <h2 className="t-display mt-5 text-[clamp(3.25rem,6vw,6rem)]">
            Bitcoin Runes.
            <br />
            <span className="t-molten">Built on 4663.</span>
          </h2>
          <p className="mt-8 text-[17px] font-medium tracking-[-0.01em]">Launch with ETH. 0% platform fees.</p>
          <p className="mt-3 max-w-[520px] text-[15px] leading-[1.65] text-fg-3">
            Every market on RUNE4663 starts as a real Rune etched on Bitcoin. Robinhood Chain adds the market: a fixed-supply mirror on an ETH curve, with a public receipt for every step from the etching to the last trade.
          </p>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[14px]">
            <Link href="/docs" className="group inline-flex items-center gap-1.5 text-accent-ink">Read the docs <ArrowRight size={15} strokeWidth={1.75} className="transition-transform group-hover:translate-x-0.5" /></Link>
            <a href="#contracts" className="group inline-flex items-center gap-1.5 text-accent-ink">Check the contracts <ArrowRight size={15} strokeWidth={1.75} className="transition-transform group-hover:translate-x-0.5" /></a>
          </div>
        </div>
        <div className="heat overflow-hidden rounded-[22px] border border-line bg-surface">
          <Row
            n="01"
            title="Etch it on Bitcoin"
            art={
              <div className="rotate-[-1.5deg] rounded-[16px] border border-line bg-bg/60 p-4 shadow-[var(--shadow)] transition-transform duration-300 hover:rotate-0">
                <div className="flex items-center gap-2 text-[13px] font-semibold"><span className="grid size-6 place-items-center rounded-full bg-accent text-on-accent"><Bitcoin size={14} strokeWidth={2} aria-hidden /></span> Runestone · {network.bitcoinNetwork === "signet" ? "Signet" : "Bitcoin"}</div>
                <dl className="mt-4 space-y-2 font-mono text-[12px]">
                  {[["Rune", name], ["Symbol", sample?.symbol ?? "ᚱ"], ["Divisibility", String(sample?.divisibility ?? 1)], ["Supply", sample ? fmtNum(Number(formatUnits(BigInt(sample.supply), sample.divisibility))) : "4,663,000"]].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4"><dt className="text-fg-3">{k}</dt><dd className="truncate">{v}</dd></div>
                  ))}
                </dl>
                <div className="mt-4 rounded-full bg-accent py-2 text-center text-[13px] font-semibold text-on-accent">Sign the reveal</div>
              </div>
            }
          >
            Commit and reveal from your own Bitcoin wallet. The launch page hands you the exact runestone fields. Name, divisibility and supply are fixed at the runestone.
          </Row>
          <Row
            n="02"
            title="Anchor and verify"
            art={
              <div className="rounded-[16px] border border-line bg-bg/60 p-4 font-mono text-[12px] shadow-[var(--shadow)]">
                <div className="flex justify-between gap-4"><span className="text-fg-3">anchored</span><span className="truncate">{name}</span></div>
                <div className="mt-4 flex items-center justify-between"><span className="text-fg-3">confirmations</span><span>{network.bitcoinConfirmations} / {network.bitcoinConfirmations}</span></div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full w-full rounded-full bg-gradient-to-r from-accent-ink to-accent" /></div>
                <p className="mt-4 flex items-center gap-2 text-pos"><Check size={14} strokeWidth={2} /> runestone matches</p>
                <p className="mt-2 flex justify-between"><span className="text-fg-3">Rune ID</span><span>{sample?.runeId ?? "335293:49"}</span></p>
              </div>
            }
          >
            Pin the reveal transaction to your Draft. The tracker decodes the runestone and counts confirmations until the name matches byte for byte. Then the Rune ID is written on chain.
          </Row>
          <Row n="03" title="Trade on the curve" art={<CurveSim virtualEth={0.5} compact />}>
            A fixed-supply mirror clones in, the Market Charter locks, and the first ETH can buy. Optional Blind Batch keeps bots out of block one. Drag the slider to see what each ETH buys.
          </Row>
        </div>
      </div>
    </section>
  );
}

export function Journey() {
  return (
    <section id="lifecycle" className="wrap pb-20 md:pb-28">
      <div className="heat rounded-[22px] border border-line bg-surface p-5 md:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p className="kicker">The journey</p>
          <p className="text-[13px] text-fg-3">After the etching, every step leaves a receipt anyone can replay.</p>
        </div>
        <div className="mt-8"><LifecycleTrack /></div>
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

export function Charter() {
  return (
    <section id="contracts" className="wrap pb-20 md:pb-28">
      <Head kicker="Market Charter" title="Fees you can read in the contract." />
      <dl className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {CHARTER.map((c) => (
          <div key={c.k} className="heat lift rounded-[18px] border border-line bg-surface p-5">
            <dt className="text-[13px] text-fg-3">{c.k}</dt>
            <dd className="mt-2 text-[30px] font-semibold leading-none tracking-[-0.03em] text-accent-ink tnum">{c.v}</dd>
            <dd className="mt-3 text-[14px] leading-[1.55] text-fg-2">{c.d}</dd>
            {"src" in c && C ? (
              <dd className="mt-3">
                <a href={`${explorerAddress(C.launchpad.address)}?tab=contract`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[12px] text-fg-3 hover:text-accent-ink">
                  Read the source <ArrowUpRight size={12} strokeWidth={1.5} />
                </a>
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
      <div className="mt-16 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 className="t-h3">Contract registry</h3>
          <p className="mt-2 text-[15px] text-fg-2">Every address the site talks to, with its verified source on the explorer.</p>
        </div>
        <Link href="/developers" className="group inline-flex items-center gap-1.5 font-mono text-[13px] text-fg-2 hover:text-accent-ink">Read API <ArrowUpRight size={14} strokeWidth={1.5} /></Link>
      </div>
      <div className="mt-6"><ContractRegistry /></div>
    </section>
  );
}

export function BringRune() {
  return (
    <section className="wrap pb-24 md:pb-32">
      <div className="heat flex flex-wrap items-center justify-between gap-6 rounded-[22px] border border-line bg-surface/80 p-6 backdrop-blur md:p-8">
        <div className="max-w-[620px]">
          <p className="kicker">Already etched a Rune?</p>
          <h2 className="mt-3 text-[24px] font-semibold tracking-[-0.02em]">Bring it to RUNE4663.</h2>
          <p className="mt-2 text-[15px] leading-[1.6] text-fg-3">Anchor the reveal txid from your Bitcoin wallet. Once the runestone verifies, its market opens on an ETH curve with a public Origin Passport.</p>
        </div>
        <Link href="/launch" className="btn btn-primary btn-lg group">
          Anchor your Rune <ArrowRight size={18} strokeWidth={1.75} className="transition-transform duration-150 group-hover:translate-x-0.5" />
        </Link>
      </div>
    </section>
  );
}

const NAV = [
  ["Markets", "/runes"], ["Launch", "/launch"], ["Origin Pass", "/pass"], ["Vault", "/vault"], ["Editions", "/editions"], ["Portfolio", "/portfolio"], ["Docs", "/docs"], ["API", "/developers"], ["Labs", "/labs"],
] as const;

export function Closing() {
  const ca = process.env.NEXT_PUBLIC_TOKEN_CA;
  return (
    <footer className="relative overflow-hidden">
      <div className="wrap">
        <h2 className="t-display">
          Your Rune.
          <br />
          <span className="t-molten">Built on 4663.</span>
        </h2>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-6 border-t border-line pt-8">
          <p className="max-w-[460px] text-[15px] leading-[1.6] text-fg-3">0% platform fee. Robinhood Chain gas and your Bitcoin etching fee are the only costs, and you see them before you sign.</p>
          <Link href="/launch" className="btn btn-primary btn-lg group">
            Launch a Rune <ArrowRight size={18} strokeWidth={1.75} className="transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>
        </div>
        <div className="group mt-20 flex justify-center md:mt-28">
          <Image src="/brand/wordmark-lg.png" alt="RUNE4663" width={1204} height={288} className="h-auto w-[min(88vw,1100px)] drop-shadow-[0_18px_40px_rgb(70_20_0/0.45)] transition-transform duration-700 ease-out group-hover:-translate-y-1 dark:drop-shadow-[0_18px_60px_rgb(245_120_30/0.28)]" />
        </div>
      </div>
      <div className="wrap mt-16 border-t border-line py-8 md:mt-20">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[12px] text-fg-3">
          <span className="font-sans text-[13px] font-semibold text-fg">$RUNE4663{ca ? " CA" : ""}</span>
          {ca ? <span className="rounded-full border border-line px-3 py-1">{ca}</span> : null}
          <span>{network.chainName} · chain {network.chainId}</span>
          <span>0% platform fees, by contract</span>
        </div>
        <p className="mt-6 text-[13px] text-fg-2">Bitcoin Runes. Building on Robinhood Chain.</p>
        <nav className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-fg-3">
          {NAV.map(([l, h]) => (
            <Link key={h} href={h} className="transition-colors duration-150 hover:text-fg">{l}</Link>
          ))}
          <a href="https://x.com/rune4663" target="_blank" rel="noreferrer" className="transition-colors duration-150 hover:text-fg">X</a>
        </nav>
        <p className="mt-6 text-[12px] text-fg-3">© 2026 RUNE4663</p>
      </div>
    </footer>
  );
}

