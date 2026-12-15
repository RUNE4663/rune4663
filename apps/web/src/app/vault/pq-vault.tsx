"use client";

import { useEffect, useState } from "react";
import { formatEther, hashTypedData, parseEther, zeroAddress, type Address, type Hex } from "viem";
import { useAccount, usePublicClient, useReadContract } from "wagmi";
import { Download, KeyRound } from "lucide-react";
import { Btn, inputCls, Panel, TxLine } from "@/components/ui";
import { WalletButton } from "@/components/connect-button";
import { network } from "@/config/networks";
import { C } from "@/lib/contracts";
import { fmtNum } from "@/lib/format";
import { PQ_DOMAIN, RECOVER_TYPES, WITHDRAW_TYPES } from "@/lib/pq";
import { keyHash, loadPq, newPq, openRecovery, pqSign, savePq, sealRecovery, type PqKeys } from "@/lib/pq-client";
import { useTx } from "@/lib/use-tx";

function download(name: string, data: object) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  a.download = name;
  a.click();
}

async function attest(body: object): Promise<Hex> {
  const r = await fetch("/api/pq/attest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message ?? "Verifier refused");
  return j.data.attestation as Hex;
}

export function PqVault() {
  const { address } = useAccount();
  const client = usePublicClient();
  const { state, send } = useTx();
  const [keys, setKeys] = useState<PqKeys | null>(null);
  const [dep, setDep] = useState("");
  const [wd, setWd] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => setKeys(loadPq()), []);

  const vault = C?.pqVault;
  const accountId = useReadContract({ ...vault!, functionName: "accountOf", args: [address!], query: { enabled: Boolean(vault && address) } });
  const id = (accountId.data as bigint | undefined) ?? 0n;
  const account = useReadContract({ ...vault!, functionName: "accounts", args: [id], query: { enabled: Boolean(vault) && id > 0n } });
  const bal = useReadContract({ ...vault!, functionName: "balances", args: [id, zeroAddress], query: { enabled: Boolean(vault) && id > 0n } });
  const acct = account.data as readonly [Address, Hex, Hex, bigint, Address, bigint] | undefined;
  const keyMatches = Boolean(keys && acct && keyHash(keys) === acct[1]);
  const refresh = () => { accountId.refetch(); account.refetch(); bal.refetch(); };

  if (!vault) return null;

  async function register() {
    const k = keys ?? newPq();
    savePq(k);
    setKeys(k);
    const { payload, recoverySecret } = await sealRecovery(k);
    download(`rune4663-pq-recovery-${network.key}.json`, { recoverySecret, publicKey: k.publicKey });
    if (await send({ ...vault!, functionName: "registerKey", args: [keyHash(k), payload] })) refresh();
  }

  async function withdraw() {
    setNote("");
    try {
      const amount = parseEther(wd);
      const deadline = Math.floor(Date.now() / 1000) + 900;
      const digest = hashTypedData({ domain: PQ_DOMAIN(network.chainId, vault!.address), types: WITHDRAW_TYPES, primaryType: "Withdraw", message: { owner: address!, token: zeroAddress, amount, to: address!, nonce: acct![3], deadline: BigInt(deadline), pqKeyHash: acct![1] } });
      const attestation = await attest({ kind: "withdraw", owner: address, token: zeroAddress, amount: amount.toString(), to: address, deadline, publicKey: keys!.publicKey, signature: pqSign(keys!, digest) });
      if (await send({ ...vault!, functionName: "withdraw", args: [zeroAddress, amount, address, BigInt(deadline), attestation] })) { setWd(""); refresh(); }
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Withdraw failed");
    }
  }

  async function recover(file: File, oldId: string) {
    setNote("");
    try {
      const { recoverySecret } = JSON.parse(await file.text()) as { recoverySecret: Hex };
      const logs = await client!.getContractEvents({ ...vault!, eventName: "KeyRegistered", args: { accountId: BigInt(oldId) }, fromBlock: BigInt(network.deployment!.startBlock) });
      const last = logs.at(-1) as { args: { encryptedRecovery: Hex } } | undefined;
      if (!last) throw new Error("No key registered for that account");
      const k = await openRecovery(last.args.encryptedRecovery, recoverySecret);
      const a = (await client!.readContract({ ...vault!, functionName: "accounts", args: [BigInt(oldId)] })) as readonly [Address, Hex, Hex, bigint, Address, bigint];
      const deadline = Math.floor(Date.now() / 1000) + 900;
      const digest = hashTypedData({ domain: PQ_DOMAIN(network.chainId, vault!.address), types: RECOVER_TYPES, primaryType: "Recover", message: { accountId: BigInt(oldId), newOwner: address!, nonce: a[3], deadline: BigInt(deadline), pqKeyHash: a[1] } });
      const attestation = await attest({ kind: "recover", accountId: Number(oldId), newOwner: address, deadline, publicKey: k.publicKey, signature: pqSign(k, digest) });
      savePq(k);
      setKeys(k);
      await send({ ...vault!, functionName: "startRecovery", args: [BigInt(oldId), address, BigInt(deadline), attestation] });
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Recovery failed");
    }
  }

  const [recId, setRecId] = useState("");
  return (
    <Panel title="PQ Vault" meta="ML-DSA-65 · ML-KEM-768">
      <p className="text-[14px] leading-[1.6] text-fg-2">Withdrawals need your wallet and a post-quantum signature, checked by a named verifier and enforced on-chain through EIP-712. The ML-DSA key never leaves this browser.</p>
      {!address ? (
        <div className="mt-4"><WalletButton /></div>
      ) : id === 0n ? (
        <div className="mt-4 space-y-3">
          <Btn onClick={register}><KeyRound size={16} strokeWidth={1.5} /> Create PQ account</Btn>
          <p className="font-mono text-[11px] leading-[1.6] text-fg-3">Downloads your recovery key. The on-chain payload is the ML-DSA seed sealed to it: 1,148 bytes, useless without the file.</p>
          <div className="border-t border-line pt-3">
            <p className="text-[13px] text-fg-2">Lost the old wallet? Recover an account to this one.</p>
            <div className="mt-2 flex gap-2">
              <input className={`${inputCls} w-28`} inputMode="numeric" placeholder="Account #" value={recId} onChange={(e) => setRecId(e.target.value.replace(/\D/g, ""))} />
              <label className={`inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-[10px] border border-line-strong text-[14px] transition-colors duration-150 hover:bg-raised ${recId ? "" : "pointer-events-none opacity-50"}`}>
                Recovery file
                <input type="file" accept="application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) recover(f, recId); }} />
              </label>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <dl className="grid grid-cols-2 gap-3 font-mono text-[13px] tnum">
            <div><dt className="text-[12px] text-fg-3">Account</dt><dd>#{id.toString()}</dd></div>
            <div><dt className="text-[12px] text-fg-3">Vaulted</dt><dd>{fmtNum(Number(formatEther((bal.data as bigint | undefined) ?? 0n)), 6)} ETH</dd></div>
            <div><dt className="text-[12px] text-fg-3">Nonce</dt><dd>{acct ? acct[3].toString() : "…"}</dd></div>
            <div><dt className="text-[12px] text-fg-3">Key in browser</dt><dd className={keyMatches ? "text-pos" : "text-neg"}>{keyMatches ? "matches" : "missing"}</dd></div>
          </dl>
          <div className="flex gap-2">
            <input className={`${inputCls} font-mono`} inputMode="decimal" placeholder="ETH" value={dep} onChange={(e) => setDep(e.target.value.replace(/[^0-9.]/g, ""))} />
            <Btn variant="quiet" disabled={!dep} onClick={async () => { if (await send({ ...vault!, functionName: "deposit", args: [zeroAddress, parseEther(dep)], value: parseEther(dep) })) { setDep(""); refresh(); } }}>Deposit</Btn>
          </div>
          <div className="flex gap-2">
            <input className={`${inputCls} font-mono`} inputMode="decimal" placeholder="ETH" value={wd} onChange={(e) => setWd(e.target.value.replace(/[^0-9.]/g, ""))} />
            <Btn disabled={!wd || !keyMatches} onClick={withdraw}>Withdraw</Btn>
          </div>
          {acct && acct[4] !== zeroAddress ? (
            <div className="rounded-[10px] border border-line bg-raised p-3 font-mono text-[12px]">
              Recovery to {acct[4].slice(0, 8)}… ready {new Date(Number(acct[5]) * 1000).toLocaleString()}
              <div className="mt-2 flex gap-2">
                <Btn variant="quiet" className="h-9 text-[13px]" onClick={() => send({ ...vault!, functionName: "cancelRecovery", args: [] })}>Cancel</Btn>
                <Btn variant="quiet" className="h-9 text-[13px]" disabled={Date.now() / 1000 < Number(acct[5])} onClick={() => send({ ...vault!, functionName: "finalizeRecovery", args: [id] })}>Finalize</Btn>
              </div>
            </div>
          ) : null}
          {keys ? <button type="button" className="inline-flex items-center gap-1.5 font-mono text-[12px] text-fg-3 hover:text-fg" onClick={() => download(`rune4663-pq-key-${network.key}.json`, keys)}><Download size={14} strokeWidth={1.5} /> Export ML-DSA key</button> : null}
        </div>
      )}
      {note ? <p className="mt-3 font-mono text-[12px] text-neg">{note}</p> : null}
      <TxLine state={state} />
    </Panel>
  );
}
