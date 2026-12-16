import type { Metadata } from "next";
import { db } from "@rune4663/db";
import { PageHead, Panel, Shell } from "@/components/ui";
import { explorerTx } from "@/config/networks";
import { shortHash, timeAgo } from "@/lib/format";
import bench from "@/config/zk-bench.json";
import { PassFlow } from "./pass-flow";

const kb = (b: number) => `${(b / 1_048_576).toFixed(1)} MB`;

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Origin Pass" };

export default async function PassPage() {
  const [roots, issued, used] = await Promise.all([
    db().originPassRoot.findMany({ orderBy: { publishedAt: "desc" }, take: 5 }).catch(() => []),
    db().originPassLeaf.count().catch(() => 0),
    db().passUse.count().catch(() => 0),
  ]);
  return (
    <Shell>
      <PageHead kicker="Origin Pass" title="Prove you're a Bitcoiner without saying which one">
        Sign once with your Bitcoin wallet. You get a secret that lives in this browser. Later, a zero-knowledge proof shows you are in the set, and nothing ties the proof back to your Bitcoin address.
      </PageHead>
      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <PassFlow />
        <aside className="space-y-4">
          <Panel title="Published roots" meta={issued ? `${issued} passes issued` : "Poseidon depth 16"}>
            {roots.length ? (
              <ul className="space-y-3 font-mono text-[12px]">
                {roots.map((r) => (
                  <li key={r.root}>
                    <div className="flex justify-between"><span className="truncate" title={r.root}>{shortHash(BigInt(r.root).toString(16).padStart(64, "0"))}</span><a className="text-fg-3 hover:text-accent-ink" href={explorerTx(r.txHash)} target="_blank" rel="noreferrer">{timeAgo(r.publishedAt)}</a></div>
                    <p className="mt-0.5 text-fg-3">{r.issuedCount} members · {r.ruleSummary}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="font-mono text-[12px] leading-[1.7] text-fg-3">The issuer publishes a new Merkle root within ten minutes of the first pass. Only the root and the member count go on-chain.</p>
            )}
            {used ? <p className="mt-4 border-t border-line pt-3 font-mono text-[12px] text-fg-2">{used} nullifiers spent across launches</p> : null}
          </Panel>
          <Panel title="What the server keeps">
            <ul className="space-y-2 text-[13px] leading-[1.6] text-fg-2">
              <li>Your commitment, as a leaf. It is a Poseidon hash of two random numbers only you have.</li>
              <li>An HMAC of your Bitcoin address with a server secret, so one address gets one pass. The address itself is dropped.</li>
              <li>Never a mapping from address to commitment.</li>
            </ul>
            <p className="mt-3 font-mono text-[11px] leading-[1.6] text-fg-3">circuit: membership + nullifier = Poseidon(nullifier, scope) + signal = keccak(wallet) mod p · {bench.constraints.toLocaleString("en-US")} constraints · {bench.scheme}</p>
          </Panel>
          <Panel title="Proof bench" meta={`measured ${bench.measuredAt}`}>
            <dl className="space-y-1.5 font-mono text-[12px]">
              {([
                ["Constraints", bench.constraints.toLocaleString("en-US")],
                ["Tree depth", `${bench.treeDepth} · ${(2 ** bench.treeDepth).toLocaleString("en-US")} leaves`],
                ["Prove, median of 5", `${bench.proveMsMedian} ms`],
                ["Verify off-chain", `${bench.verifyMsOffchain} ms`],
                ["Proof size", `${bench.proofBytes} bytes + ${bench.publicInputs} public inputs`],
                ["verifyProof call", `${bench.verifyGas.toLocaleString("en-US")} gas`],
                ["Download once", `${kb(bench.zkeyBytes)} zkey · ${kb(bench.wasmBytes)} wasm`],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-fg-3">{k}</dt><dd className="text-right">{v}</dd></div>
              ))}
            </dl>
            <p className="mt-3 text-[13px] leading-[1.6] text-fg-2">Failure modes, each one tested: a proof replayed from another wallet fails the signal check, a second use of the same scope hits NullifierUsed, a root the issuer never published hits UnknownRoot, and one flipped bit in a public input fails the pairing.</p>
            <p className="mt-2 font-mono text-[11px] leading-[1.6] text-fg-3">{bench.machine}. Your own proving time shows next to the claim button. Trusted setup is single-party today; a multi-party ceremony swaps the verifier in place.</p>
          </Panel>
        </aside>
      </div>
    </Shell>
  );
}
