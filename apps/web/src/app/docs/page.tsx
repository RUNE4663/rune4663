import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { ContractRegistry } from "@/components/landing/contract-registry";
import { PageHead, Shell } from "@/components/ui";
import { network } from "@/config/networks";
import { STATES, STATE_RUNE } from "@/lib/lifecycle";
import { DocNav } from "./doc-nav";
import { Switchboard } from "./switchboard";

// The pause board reads chain state on each request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Docs",
  description: "How RUNE4663 works: etching, the Origin Passport, the ETH curve, Market Charter, Blind Batch, Origin Pass, Mirror Vault, rewards and the contracts behind them.",
};

const TOC = [
  { id: "overview", title: "Overview", glyph: "ᚱ" },
  { id: "quick-start", title: "Quick start", glyph: "ᚠ" },
  { id: "lifecycle", title: "Artifact states", glyph: "ᚲ" },
  { id: "passport", title: "Origin Passport", glyph: "ᛟ" },
  { id: "curve", title: "Trading on the curve", glyph: "ᛚ" },
  { id: "charter", title: "Market Charter", glyph: "ᛏ" },
  { id: "batch", title: "Blind Batch", glyph: "ᛒ" },
  { id: "pass", title: "Origin Pass", glyph: "ᛉ" },
  { id: "vault", title: "Mirror Vault", glyph: "ᛁ" },
  { id: "rewards", title: "Holder rewards", glyph: "ᚷ" },
  { id: "pq", title: "PQ Vault", glyph: "ᛗ" },
  { id: "editions", title: "Artifact Editions", glyph: "ᛖ" },
  { id: "labs", title: "Labs", glyph: "ᚨ" },
  { id: "contracts", title: "Contracts", glyph: "ᛞ" },
  { id: "api", title: "API and SDK", glyph: "ᚹ" },
  { id: "safety", title: "Safety switches", glyph: "ᛊ" },
  { id: "roadmap", title: "Roadmap", glyph: "ᛃ" },
  { id: "faq", title: "FAQ", glyph: "ᚾ" },
];

function Sec({ id, kicker, title, children }: { id: string; kicker: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28 border-b border-line py-12 first:pt-2 last:border-0">
      <p className="kicker">{kicker}</p>
      <h2 className="t-h2 mt-3">{title}</h2>
      <div className="mt-5 max-w-[760px] space-y-4 text-[15.5px] leading-[1.7] text-fg-2 [&_strong]:font-semibold [&_strong]:text-fg">{children}</div>
    </section>
  );
}

function Code({ children }: { children: string }) {
  return <pre className="heat overflow-x-auto rounded-[14px] glass p-4 font-mono text-[12.5px] leading-[1.75] text-fg-2">{children}</pre>;
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="heat grid overflow-hidden rounded-[16px] glass sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="border-b border-line px-5 py-4 last:border-0 sm:[&:nth-last-child(2)]:border-0 sm:odd:border-r">
          <dt className="text-[13px] text-fg-3">{k}</dt>
          <dd className="mt-1 font-mono text-[14px] text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const ROADMAP = [
  { v: "V1", live: true, rune: "ᚠᛁᚱᛊᛏᛚᛁᚷᚺᛏ", name: "First Light", line: "One artifact, one proof loop", items: ["Origin Passport with Rune ID, etch tx and receipts", "Bitcoin commit and reveal tracker", "Fixed-supply mirror on an ETH curve", "Buy and sell terminal with min-out and impact", "Portfolio and activity console"] },
  { v: "V2", live: true, rune: "ᛒᛚᛁᚾᛞᛟᛈᛖᚾᛁᚾᚷ", name: "Blind Opening", line: "Fair launch without a dossier", items: ["Blind Batch: sealed bids, one clearing price", "Bids sealed to an ML-KEM-768 key only your wallet re-derives", "Origin Pass: Groth16 membership with nullifiers", "Mirror Vault with burn-on-return", "Holder reward rounds", "Public read API"] },
  { v: "V3", live: true, rune: "ᚨᚠᛏᛖᚱᛁᛗᚨᚷᛖᚹᚨᚢᛚᛏ", name: "Afterimage Vault", line: "Permanence and a private exit", items: ["PQ Vault: ML-DSA withdrawals, ML-KEM recovery", "Native Mode ledger, no mirror token", "Artifact Editions seeded by Bitcoin blocks", "Groth16 bench: prove time, size, gas", "24 h upgrade timelock, live pause board", "Embeddable market widget and SDK"] },
];

const FAQ = [
  ["Do I need a Bitcoin wallet?", "No. Pay the etch in ETH and the RUNE4663 relayer signs the commit and reveal on Bitcoin, then anchors your Draft with fulfillRelay. Already run ord or UniSat? Etch it yourself and paste the reveal txid. Trading only ever needs an EVM wallet on Robinhood Chain."],
  ["What does RUNE4663 charge?", "Nothing. PLATFORM_FEE_BPS is 0 in the launchpad contract. You pay Robinhood Chain gas, your Bitcoin etching fee, and the creator fee each market sets at launch, capped at 1%."],
  ["Can a creator change the fee later?", "No. The Market Charter is written once at launch and the contract has no setter for it."],
  ["What is a mirror?", "An ERC-20 on Robinhood Chain whose supply equals the etched Rune's supply times its divisibility. It trades on the curve and burns when units return to Bitcoin through the Mirror Vault."],
  ["How do I check a market is real?", "Open its Origin Passport. Every step from Draft to the first trade has a receipt hash, a transaction and a block, and the Rune ID links to the Bitcoin explorer."],
];

export default function Docs() {
  const n = network.bitcoinConfirmations;
  const delayH = (network.deployment?.contracts.timelock?.minDelay ?? 0) / 3600;
  return (
    <Shell>
      <PageHead kicker="Docs" title="Everything RUNE4663 does, in the order it happens.">
        From the runestone you sign on Bitcoin to the last trade on Robinhood Chain. Every cap below is a constant in a verified contract.
      </PageHead>
      <div className="grid grid-cols-1 gap-10 pt-10 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_260px] xl:gap-14">
        <DocNav items={TOC} />
        <article className="min-w-0">
          <Sec id="overview" kicker="Overview" title="Bitcoin Runes, building on Robinhood Chain.">
            <p>RUNE4663 is a launchpad for Bitcoin Runes. Every market starts as a real Rune etched on Bitcoin. Robinhood Chain adds the market around it: a fixed-supply mirror token, an ETH bonding curve, a locked fee charter, and a public receipt for every step.</p>
            <p id="fees" className="scroll-mt-28"><strong>0% platform fees.</strong> The launchpad routes nothing to the platform; the constant is in the verified source. The only costs are Robinhood Chain gas, your Bitcoin etching fee, and the creator fee each market sets for itself.</p>
            <Facts rows={[["Network", `${network.chainName} · ${network.chainId}`], ["Bitcoin side", network.bitcoinNetwork === "signet" ? "Signet" : "Bitcoin mainnet"], ["Confirmations to verify", String(n)], ["Platform fee", "0 bps, by contract"]]} />
          </Sec>

          <Sec id="quick-start" kicker="Quick start" title="Four moves from idea to market.">
            <ol className="space-y-3">
              {[
                ["Draft", "Write the name, ticker, divisibility, supply and art to RuneOriginRegistry from your EVM wallet."],
                ["Etch", "Pay one ETH quote with requestRelay and the relayer etches the commit and reveal, or sign them from your own Bitcoin wallet with the fields the launch page hands you."],
                ["Anchor", `fulfillRelay pins the reveal txid for you, or anchor your own. The tracker decodes the runestone and waits for ${n} ${n === 1 ? "confirmation" : "confirmations"}.`],
                ["Open", "Pick the Market Charter and launch. The mirror clones in and the curve takes its first ETH."],
              ].map(([k, v], i) => (
                <li key={k} className="heat flex gap-4 rounded-[16px] glass p-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent font-mono text-[13px] text-on-accent">0{i + 1}</span>
                  <span><strong>{k}.</strong> {v}</span>
                </li>
              ))}
            </ol>
            <Link href="/launch" className="btn btn-primary group mt-2">Start a launch <ArrowRight size={16} strokeWidth={1.75} className="transition-transform group-hover:translate-x-0.5" /></Link>
          </Sec>

          <Sec id="lifecycle" kicker="Artifact states" title="Six states, each carved with its rune.">
            <p>An artifact only moves forward. Every move writes a receipt that chains to the one before it, so the whole history can be replayed from the registry alone.</p>
            <ul className="heat divide-y divide-line overflow-hidden rounded-[16px] glass">
              {STATES.map((s) => (
                <li key={s} className="grid grid-cols-[44px_1fr] gap-3 px-5 py-4 md:grid-cols-[44px_140px_1fr]">
                  <span className="font-rune text-[26px] leading-none text-accent-ink">{STATE_RUNE[s].glyph}</span>
                  <span><span className="font-semibold text-fg">{s}</span><span className="block text-[12.5px] text-fg-3">{STATE_RUNE[s].name}, {STATE_RUNE[s].meaning}</span></span>
                  <span className="col-span-2 text-[14.5px] md:col-span-1">{STATE_RUNE[s].detail}</span>
                </li>
              ))}
            </ul>
          </Sec>

          <Sec id="passport" kicker="Origin Passport" title="One page that proves where a Rune came from.">
            <p>Every artifact has an Origin Passport: the Rune ID, the etch transaction, the creator, the Market Charter and the full receipt chain. Each receipt is a hash over the previous receipt and the new state.</p>
            <Code>{"receipt[n] = keccak256(receipt[n-1], artifactId, toState, data, block.number)"}</Code>
            <p>Anyone can recompute the chain from the registry events and compare it to what the Passport shows. The read API serves the same data as JSON.</p>
          </Sec>

          <Sec id="curve" kicker="Trading on the curve" title="Constant product, priced in ETH.">
            <p>Each market starts with a virtual ETH reserve and the whole mirror supply on the curve. Buys add ETH and remove tokens; sells do the reverse. The quote is the same math the contract runs.</p>
            <Code>{"tokensOut = R_token − (R_eth × R_token) / (R_eth + ethIn)\nR_eth = virtualEth + realEth"}</Code>
            <p>Every trade takes a <strong>min-out</strong>, so a quote that moves past your slippage reverts instead of filling. Markets can open with an <strong>anti-snipe window</strong> of up to 600 seconds with a per-wallet cap, so the first block belongs to people, not bots.</p>
            <Facts rows={[["Max anti-snipe window", "600 s"], ["Max dev buy", "10% of supply"], ["Max creator fee", "100 bps"], ["Platform fee", "0 bps"]]} />
          </Sec>

          <Sec id="charter" kicker="Market Charter" title="Fees fixed at launch, for the life of the market.">
            <p>The creator picks the charter once. After launch it cannot be edited by the creator, the platform or anyone else.</p>
            <ul className="list-disc space-y-2 pl-5">
              <li><strong>Creator fee</strong> up to 1% of each trade, sent to the creator.</li>
              <li><strong>Holder reward share</strong>, a slice of the creator fee set aside for holder reward rounds.</li>
              <li><strong>Dev buy</strong> up to 10% of supply in the launch transaction, disabled when a Blind Batch runs.</li>
              <li><strong>Anti-snipe</strong> window and per-wallet cap for the opening minutes.</li>
            </ul>
          </Sec>

          <Sec id="batch" kicker="Blind Batch" title="A fair opening with one clearing price.">
            <p>Instead of a race, a market can open with a Blind Batch. Buyers send sealed commitments during the commit window. When the batch closes, bids are revealed, one clearing price is computed for everyone, unfilled ETH is refunded, and filled units are claimable.</p>
            <p>Wallet caps hold across the batch, and no buyer wins because their connection was faster.</p>
            <p>Your bid never sits on a server. One wallet signature derives an ML-KEM-768 key in your browser, the bid and its salt are sealed to it with AES-256-GCM, and the sealed note rides on your commit transaction. Lose the tab, switch devices: sign again and the note reopens straight from the chain.</p>
          </Sec>

          <Sec id="pass" kicker="Origin Pass" title="Prove you belong without showing your wallet.">
            <p>Origin Pass snapshots Bitcoin holders of Runes and Ordinals into a Merkle tree. You prove membership with a Groth16 proof generated in your browser, linked to your Bitcoin address by a BIP-322-compatible signature.</p>
            <p>A nullifier makes each credential usable once per action, so nobody can claim twice or slip past a cap. The contract stores roots, counts and nullifiers, never an address-to-commitment map.</p>
            <Link href="/pass" className="inline-flex items-center gap-1.5 text-accent-ink">Get an Origin Pass <ArrowRight size={15} strokeWidth={1.75} /></Link>
          </Sec>

          <Sec id="vault" kicker="Mirror Vault" title="Back to Bitcoin, burn on return.">
            <p>The Mirror Vault keeps the books between the Bitcoin reserve and the mirror supply. Deposits mint mirror units. A return request locks your units until the Bitcoin payout lands, then burns them. Every deposit, withdrawal, pending request and reserve delta is on the reconciliation page.</p>
            <p>If the payout has not landed within 3 days, you can cancel the request and the units come straight back to your wallet.</p>
            <Link href="/vault" className="inline-flex items-center gap-1.5 text-accent-ink">Open the vault <ArrowRight size={15} strokeWidth={1.75} /></Link>
          </Sec>

          <Sec id="rewards" kicker="Holder rewards" title="Paid by hold time, settled by Merkle round.">
            <p>The holder share of creator fees accrues into rounds. At the end of each round the indexer weighs every holder by balance and hold time, applies a per-wallet cap, and posts a Merkle root to RuneRewardRounds. Holders claim with a proof from the read API.</p>
            <p>Rounds run on chain time, so the schedule is the same for everyone.</p>
          </Sec>

          <Sec id="pq" kicker="PQ Vault" title="Post-quantum keys for the things that matter most.">
            <p>RunePQVault uses a hybrid key model. ML-DSA signs withdrawal authorizations, ML-KEM encrypts recovery payloads, and both sit beside the regular EVM key rather than replacing it. The verifier and its trust assumptions are published with the contract.</p>
            <p><strong>Migrate at your own pace.</strong> Register an ML-DSA key once, then move assets in one deposit at a time. Nothing forces a full move in one transaction, and what you leave outside keeps working as before.</p>
            <p><strong>Recovery policy.</strong> Lose the EVM key and the ML-DSA key can name a new owner. The change waits 2 days, and the current owner can cancel it any time inside that window.</p>
          </Sec>

          <Sec id="editions" kicker="Artifact Editions" title="Burn to mint, seeded by Bitcoin blocks.">
            <p>A creator can open an Editions collection for their Rune. Holders burn mirror units to mint an edition whose traits come from the next Bitcoin block hash after the mint, so nobody, including the creator, can pick the outcome.</p>
            <Link href="/editions" className="inline-flex items-center gap-1.5 text-accent-ink">See Editions <ArrowRight size={15} strokeWidth={1.75} /></Link>
          </Sec>

          <Sec id="labs" kicker="Labs" title="Native Mode and the Narrative Agent.">
            <p><strong>Native Mode</strong> trades a Rune straight from the vault ledger with no mirror token. <strong>Narrative Agent</strong> runs actions for a market only from a written allowlist, inside a budget and a rate limit, and logs every decision.</p>
            <Link href="/labs" className="inline-flex items-center gap-1.5 text-accent-ink">Visit Labs <ArrowRight size={15} strokeWidth={1.75} /></Link>
          </Sec>

          <Sec id="contracts" kicker="Contracts" title="Every contract, one address each.">
            <p>Every stateful contract sits behind a UUPS proxy, so the address you check today is the address that runs tomorrow. Each one is verified on the explorer. Admin and upgrade rights live in RuneUpgradeTimelock: an upgrade is scheduled on-chain where anyone can read it, and runs only after the delay.</p>
            <div className="mt-2"><ContractRegistry /></div>
          </Sec>

          <Sec id="api" kicker="API and SDK" title="Read everything the site reads.">
            <p>The public read API serves markets, candles, trades, holders, passports, portfolios, reward proofs and the vault ledger as JSON.</p>
            <Code>{"GET /api/v1/markets\nGET /api/v1/markets/{id}/candles?interval=5m\nGET /api/v1/passport/{id}\nGET /api/v1/rewards/{round}/{address}"}</Code>
            <Link href="/developers" className="inline-flex items-center gap-1.5 text-accent-ink">Full API reference <ArrowUpRight size={15} strokeWidth={1.75} /></Link>
          </Sec>

          <Sec id="safety" kicker="Safety switches" title="One switch per feature, read live.">
            <p>Each feature has its own pause on its own contract, so a problem in one never freezes the rest. The V3 switches only stop new money going in: a paused Blind Batch still reveals, settles, claims and refunds, and a paused Editions book still lets you unlist and move your stone.</p>
            <Switchboard />
            <p><strong>Upgrades wait in public.</strong> The hot key can pause, but it cannot upgrade. Only RuneUpgradeTimelock can, after a call has sat on-chain for the full delay, so anyone watching CallScheduled sees a change a day before it lands.</p>
            <p id="disclosure" className="scroll-mt-28"><strong>Found a bug?</strong> DM <a className="text-accent-ink hover:underline" href="https://x.com/rune4663" target="_blank" rel="noreferrer">@rune4663</a> with the contract, the call and the impact. In scope: every contract in the registry above, the relayer quote and fulfil path, the PQ attest service and the read API. Please hold public posts until a fix ships; the switch board shows the moment it does.</p>
          </Sec>

          <Sec id="roadmap" kicker="Roadmap" title="Three versions, each named in runes.">
            <ol className="grid gap-4 md:grid-cols-3">
              {ROADMAP.map((r) => (
                <li key={r.v} className="heat lift rounded-[18px] glass p-5">
                  <p className="flex items-center justify-between font-mono text-[12px] text-fg-3">{r.v}{r.live ? <span className="rounded-full border border-accent/40 bg-accent/12 px-2 py-0.5 text-[11px] text-accent-ink">Live on mainnet</span> : <span className="text-[11px]">Next</span>}</p>
                  <p className="mt-2 break-all font-rune text-[17px] leading-[1.3] text-accent-ink">{r.rune}</p>
                  <p className="mt-2 text-[17px] font-semibold tracking-[-0.02em] text-fg">{r.name}</p>
                  <p className="text-[13px] text-fg-3">{r.line}</p>
                  <ul className="mt-4 space-y-1.5 text-[13.5px]">
                    {r.items.map((i) => <li key={i} className="flex gap-2"><span className="text-accent-ink">·</span>{i}</li>)}
                  </ul>
                </li>
              ))}
            </ol>
          </Sec>

          <Sec id="faq" kicker="FAQ" title="Quick answers.">
            <div className="space-y-2">
              {FAQ.map(([q, a]) => (
                <details key={q} className="heat group rounded-[16px] glass px-5 py-4 open:pb-5">
                  <summary className="flex list-none items-center justify-between gap-4 font-medium text-fg [&::-webkit-details-marker]:hidden">
                    {q}
                    <span className="font-rune text-[18px] text-accent-ink transition-transform duration-200 group-open:rotate-90" aria-hidden>ᚾ</span>
                  </summary>
                  <p className="mt-3 text-[14.5px]">{a}</p>
                </details>
              ))}
            </div>
          </Sec>
        </article>
        <aside className="hidden xl:block">
          <div className="heat sticky top-24 rounded-[18px] glass p-5">
            <p className="kicker">At a glance</p>
            <dl className="mt-4 space-y-3 font-mono text-[12.5px]">
              {[["Platform fee", "0%"], ...(delayH ? [["Upgrade delay", `${delayH} h`]] : []), ["Creator fee cap", "1%"], ["Dev buy cap", "10%"], ["Anti-snipe max", "600 s"], ["Return timeout", "3 days"], ["Confirmations", String(n)], ["Chain ID", String(network.chainId)]].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-fg-3">{k}</dt><dd className="text-fg">{v}</dd></div>
              ))}
            </dl>
            <Link href="/launch" className="btn btn-primary btn-sm mt-5 w-full">Launch a Rune</Link>
          </div>
        </aside>
      </div>
    </Shell>
  );
}
