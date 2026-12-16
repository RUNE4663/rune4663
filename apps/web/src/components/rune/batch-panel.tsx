"use client";

import { useEffect, useState } from "react";
import { encodeAbiParameters, formatEther, keccak256, parseEther, toHex, type Hex } from "viem";
import { useAccount, usePublicClient, useReadContract, useSignMessage } from "wagmi";
import { Btn, inputCls, Panel, TxLine } from "@/components/ui";
import { network } from "@/config/networks";
import { C } from "@/lib/contracts";
import { fmtNum, fmtPrice } from "@/lib/format";
import { EMPTY_PROOF, loadIdentity, provePass } from "@/lib/pass-proof";
import { bidKey, keyMessage, openBid, sealBid } from "@/lib/sealed-bid";
import { errorLine, useTx } from "@/lib/use-tx";
import type { BatchView } from "@/server/queries";

type Sealed = { amount: string; salt: Hex };

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}
const left = (ms: number) => (ms <= 0 ? "closed" : ms > 3600_000 ? `${Math.floor(ms / 3600_000)}h ${Math.floor((ms % 3600_000) / 60_000)}m` : `${Math.floor(ms / 60_000)}m ${Math.floor((ms % 60_000) / 1000)}s`);

/** Sealed bid → reveal → one clearing price. The bid rides on the commit as an ML-KEM note only this wallet can open. */
export function BatchPanel({ artifactId, symbol, decimals, b }: { artifactId: number; symbol: string; decimals: number; b: BatchView }) {
  const now = useNow();
  const { address } = useAccount();
  const { state, send } = useTx();
  const client = usePublicClient();
  const { signMessageAsync } = useSignMessage();
  const [busy, setBusy] = useState<"" | "proving" | "sealing" | "reopening">("");
  const [note, setNote] = useState("");
  const [deposit, setDeposit] = useState("");
  const [bid, setBid] = useState("");
  const key = `rune4663-batch-${artifactId}-${address?.toLowerCase()}`;
  const [sealed, setSealed] = useState<Sealed | null>(null);
  useEffect(() => {
    try {
      setSealed(address ? (JSON.parse(localStorage.getItem(key) ?? "null") as Sealed | null) : null);
    } catch {
      setSealed(null);
    }
  }, [key, address]);

  const id = BigInt(artifactId);
  const commitEnd = new Date(b.commitEnd).getTime();
  const revealEnd = new Date(b.revealEnd).getTime();
  const phase = b.settled ? "settled" : now < commitEnd ? "commit" : now < revealEnd ? "reveal" : "settle";
  const scope = useReadContract({ ...C!.pass, functionName: "scopeOf", args: [C!.batch.address, id], query: { enabled: b.requirePass } });
  const signal = useReadContract({ ...C!.pass, functionName: "signalOf", args: [address!], query: { enabled: b.requirePass && Boolean(address) } });
  const entry = useReadContract({ ...C!.batch, functionName: "entries", args: [id, address!], query: { enabled: Boolean(address) } });
  const committed = Boolean(entry.data && (entry.data as readonly [Hex, bigint, bigint, boolean])[1] > 0n);
  const keep = (s: Sealed) => (localStorage.setItem(key, JSON.stringify(s)), setSealed(s));
  const walletKey = async () => bidKey(await signMessageAsync({ message: keyMessage(network.chainId) }));

  /** Finds this wallet's commit on-chain and opens the note it carries. */
  async function reopen() {
    if (!address || !client) return;
    setBusy("reopening");
    setNote("");
    try {
      const k = await walletKey();
      const logs = await client.getContractEvents({ ...C!.batch, eventName: "Committed", args: { artifactId: id, account: address }, fromBlock: BigInt(network.deployment!.startBlock) });
      const tx = logs[0]?.transactionHash ? await client.getTransaction({ hash: logs[0].transactionHash }) : null;
      const bid = tx ? await openBid(k.secretKey, tx.input) : null;
      if (bid) keep({ amount: bid.amount.toString(), salt: bid.salt });
      else setNote("This commit carries no note this wallet can open.");
    } catch (e) {
      setNote(errorLine(e));
    }
    setBusy("");
  }

  async function commit() {
    if (!address) return;
    const amount = parseEther(bid || "0");
    const value = parseEther(deposit || "0");
    if (amount === 0n || value < amount) return;
    const salt = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const commitment = keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "bytes32" }], [id, address, amount, salt]));
    let proof = EMPTY_PROOF;
    if (b.requirePass) {
      const ident = loadIdentity();
      if (!ident) return alertLine("This batch needs an Origin Pass. Get one on the Origin Pass page first.");
      setBusy("proving");
      try {
        proof = await provePass(ident, scope.data as bigint, signal.data as bigint);
      } catch (e) {
        setBusy("");
        return alertLine(e instanceof Error ? e.message : "Proof failed");
      }
    }
    setBusy("sealing");
    let dataSuffix: Hex;
    try {
      dataSuffix = await sealBid((await walletKey()).publicKey, amount, salt);
    } catch (e) {
      setBusy("");
      return alertLine(errorLine(e));
    }
    setBusy("");
    // The browser copy is a convenience; the on-chain note is the backup.
    localStorage.setItem(key, JSON.stringify({ amount: amount.toString(), salt }));
    const rc = await send({ ...C!.batch, functionName: "commit", args: [id, commitment, proof], value, dataSuffix });
    if (rc) setSealed({ amount: amount.toString(), salt });
    else localStorage.removeItem(key);
  }
  const alertLine = (m: string) => setNote(m);

  return (
    <Panel title="Blind Batch" meta={b.requirePass ? "Origin Pass gated" : "open to any wallet"}>
      <ol className="grid grid-cols-3 gap-2 font-mono text-[12px]">
        {(["commit", "reveal", "settle"] as const).map((p) => (
          <li key={p} className={`rounded-[8px] border px-3 py-2 capitalize ${phase === p ? "border-accent/50 bg-accent/12 text-fg" : "border-line text-fg-3"}`}>
            {p}
            <span className="block text-[11px] text-fg-3">{p === "commit" ? left(commitEnd - now) : p === "reveal" ? left(revealEnd - now) : b.settled ? "done" : "anyone can call"}</span>
          </li>
        ))}
      </ol>
      <dl className="mt-4 grid grid-cols-2 gap-3 font-mono text-[13px] tnum">
        <div><dt className="text-[12px] text-fg-3">Sealed bids</dt><dd>{b.participants || "Window open"}</dd></div>
        <div><dt className="text-[12px] text-fg-3">Wallet cap</dt><dd>{fmtNum(Number(formatEther(BigInt(b.walletCap))))} ETH</dd></div>
        {b.revealedCount ? <div><dt className="text-[12px] text-fg-3">Revealed</dt><dd>{b.revealedCount} · {fmtNum(Number(formatEther(BigInt(b.totalRevealed))))} ETH</dd></div> : null}
        {b.settled ? <div><dt className="text-[12px] text-fg-3">Clearing price</dt><dd>{fmtPrice((Number(BigInt(b.clearingPriceE18)) / 1e36) * 10 ** decimals)} ETH / {symbol}</dd></div> : null}
      </dl>
      {(phase === "commit" || phase === "reveal") && !sealed && committed ? (
        <Btn className="mt-4 w-full" variant="quiet" disabled={Boolean(busy)} onClick={reopen}>{busy === "reopening" ? "Opening your note from chain" : "Reopen my sealed bid from chain"}</Btn>
      ) : null}
      {phase === "commit" && !sealed && !committed ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <input className={inputCls} inputMode="decimal" placeholder="Secret bid, ETH" value={bid} onChange={(e) => setBid(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Bid amount" />
          <input className={inputCls} inputMode="decimal" placeholder="Deposit, ETH (≥ bid)" value={deposit} onChange={(e) => setDeposit(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Deposit" />
          <p className="font-mono text-[11px] leading-[1.6] text-fg-3 sm:col-span-2">Deposit more than you bid to hide the real number. The extra comes back at claim.</p>
          <Btn className="sm:col-span-2" disabled={!address || Boolean(busy) || !bid || committed} onClick={commit}>{busy === "proving" ? "Proving membership in your browser" : busy === "sealing" ? "Sign once to derive your ML-KEM key" : "Seal bid"}</Btn>
          <p className="font-mono text-[11px] leading-[1.6] text-fg-3 sm:col-span-2">Your bid is sealed to an ML-KEM-768 key only this wallet can re-derive, and rides on the commit tx. Switch browsers and it reopens from chain.</p>
        </div>
      ) : null}
      {phase === "commit" && sealed ? <p className="mt-4 font-mono text-[12px] text-fg-2">Bid sealed: {fmtNum(Number(formatEther(BigInt(sealed.amount))))} ETH. Reveal opens when the commit window closes.</p> : null}
      {phase === "reveal" && sealed ? <Btn className="mt-4 w-full" onClick={() => send({ ...C!.batch, functionName: "reveal", args: [id, BigInt(sealed.amount), sealed.salt] })}>Reveal {fmtNum(Number(formatEther(BigInt(sealed.amount))))} ETH bid</Btn> : null}
      {phase === "settle" ? <Btn className="mt-4 w-full" onClick={() => send({ ...C!.batch, functionName: "settle", args: [id] })}>Settle at one price</Btn> : null}
      {phase === "settled" ? <Btn className="mt-4 w-full" variant="quiet" onClick={() => send({ ...C!.batch, functionName: "claim", args: [id] })}>Claim tokens and refund</Btn> : null}
      {note ? <p className="mt-3 font-mono text-[12px] text-neg">{note}</p> : null}
      <TxLine state={state} />
    </Panel>
  );
}
