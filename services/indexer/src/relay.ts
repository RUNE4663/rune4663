// ETH-funded etching relayer. For each Draft with an open requestRelay escrow it etches the Rune on Bitcoin from the
// project relay wallet (commit, wait 6 blocks, reveal), then calls fulfillRelay so the Draft becomes Anchored and the
// escrow pays the relay treasury. The verify step stays with etchTick, exactly as for a self-etched Rune.
import type { PublicClient } from "viem";
import { db } from "@rune4663/db";
import { esplora, tipHeight } from "@rune4663/core/bitcoin";
import { COMMIT_CONFIRMATIONS, etchedOnBitcoin, nameProblem, quoteEtch, type Etching } from "@rune4663/core/etch";
import { buildCommit, buildReveal, relayWallet, type BtcNetwork, type Utxo } from "@rune4663/core/etch-tx";
import { runeOriginRegistryAbi } from "@rune4663/contracts/abi";

type Send = (label: string, req: never) => Promise<`0x${string}`>;
type Row = NonNullable<Awaited<ReturnType<ReturnType<typeof db>["etchRelay"]["findUnique"]>>>;

// The relayer only starts when the escrow outlives a commit plus 6 blocks with room to spare.
export const MIN_RUNWAY_SECONDS = 3 * 3600;

/** What the relayer does next for one escrow, from stored progress and chain time. Pure, so it is unit-tested. */
export function nextStep(row: Pick<Row, "commitTxid" | "revealTxid"> | null, deadline: bigint, now: bigint): "commit" | "reveal" | "fulfill" | "too_late" {
  if (!row?.commitTxid) return deadline - now < BigInt(MIN_RUNWAY_SECONDS) ? "too_late" : "commit";
  if (now > deadline) return "too_late";
  return row.revealTxid ? "fulfill" : "reveal";
}

const known = (msg: string) => /already|txn-already-known|duplicate|bad-txns-inputs-missingorspent/i.test(msg);

async function broadcast(hex: string) {
  try {
    await esplora<string>("/tx", { method: "POST", body: hex });
  } catch (err) {
    if (!known(err instanceof Error ? err.message : String(err))) throw err;
  }
}

/** Re-sends a stored transaction the Bitcoin API no longer knows (dropped from the mempool). */
async function ensureSeen(txid: string, hex: string) {
  try {
    return await esplora<{ confirmed: boolean; block_height?: number }>(`/tx/${txid}/status`);
  } catch {
    await broadcast(hex);
    return { confirmed: false };
  }
}

export function relayWorker(o: { pub: PublicClient; send: Send; wif: string; network: BtcNetwork; registry: `0x${string}` }) {
  const w = relayWallet(o.wif, o.network);

  async function ownUtxos(): Promise<Utxo[]> {
    const out: Utxo[] = [];
    for (const u of await esplora<Utxo[]>(`/address/${w.address}/utxo`)) {
      if (u.status.confirmed) out.push(u);
      // Our own unconfirmed change is safe to chain on; someone else's payment can be replaced and orphan the commit.
      else if ((await esplora<{ vin: { prevout: { scriptpubkey_address?: string } }[] }>(`/tx/${u.txid}`)).vin.every((i) => i.prevout.scriptpubkey_address === w.address)) out.push(u);
    }
    return out;
  }

  return async function relayTick() {
    const drafts = await db().artifact.findMany({ where: { state: "Draft" }, orderBy: { id: "asc" }, take: 50 });
    if (!drafts.length) return;
    const now = (await o.pub.getBlock()).timestamp; // chain time: the contract checks deadlines against it
    let committed = false; // one new commit per tick, so two commits never pick the same coins

    for (const a of drafts) {
      const [, amount, deadline, settled] = (await o.pub.readContract({ address: o.registry, abi: runeOriginRegistryAbi, functionName: "relays", args: [BigInt(a.id)] })) as readonly [string, bigint, bigint, boolean];
      if (amount === 0n || settled) continue;
      const e: Etching = { name: a.runeName, symbol: a.symbol, divisibility: a.divisibility, premine: BigInt(a.supply.toFixed(0)) * 10n ** BigInt(a.divisibility) };
      const row = await db().etchRelay.findUnique({ where: { artifactId: a.id } });
      const save = (data: Partial<Omit<Row, "artifactId" | "updatedAt">>) =>
        db().etchRelay.upsert({
          where: { artifactId: a.id },
          create: { artifactId: a.id, amountWei: amount.toString(), deadline: new Date(Number(deadline) * 1000), status: "waiting", detail: "", ...data },
          update: { amountWei: amount.toString(), deadline: new Date(Number(deadline) * 1000), ...data },
        });

      try {
        const step = nextStep(row, deadline, now);
        if (step === "too_late") {
          if (row?.status !== "failed")
            await save({ status: "failed", detail: row?.revealTxid ? `The escrow deadline passed before anchoring. The Rune is etched in ${row.revealTxid}; anchor that txid yourself or reclaim the ETH.` : "The escrow deadline is too close to etch safely. Reclaim the ETH once it passes and request again." });
          continue;
        }

        if (step === "commit") {
          if (committed || row?.status === "failed") continue; // failed names never become valid

          const problem = nameProblem(e.name, await tipHeight(), o.network);
          const taken = await db().artifact.findFirst({ where: { runeName: e.name, id: { not: a.id }, state: { not: "Draft" } }, select: { id: true } });
          if (problem || taken) {
            await save({ status: "failed", detail: problem ?? `${e.name} is already etched through RUNE4663 (#${taken!.id}). Reclaim the ETH after the deadline.` });
            continue;
          }
          if (await etchedOnBitcoin(e.name, o.network)) {
            await save({ status: "failed", detail: `${e.name} is already etched on Bitcoin. Reclaim the ETH after the deadline.` });
            continue;
          }
          const q = await quoteEtch(e);
          if (amount < q.costWei) {
            await save({ status: "underfunded", feeRate: Number(q.feeRate), costSats: Number(q.sats), detail: `Bitcoin fees rose to ${q.feeRate} sat/vB; the etch now costs more than the escrow. Retrying every minute.` });
            continue;
          }
          const c = buildCommit(w, e, await ownUtxos(), q.feeRate);
          // Stored before broadcast, so a crash in between re-sends the same transaction instead of building a second one.
          await save({ status: "committed", detail: `Commit broadcast; the reveal follows at ${COMMIT_CONFIRMATIONS} confirmations`, feeRate: Number(q.feeRate), costSats: Number(q.sats), commitTxid: c.txid, commitHex: c.hex, commitValue: Number(c.commitValue) });
          try {
            await broadcast(c.hex);
          } catch (err) {
            await save({ status: "waiting", commitTxid: null, commitHex: null, commitValue: null, detail: "Commit was rejected by Bitcoin; retrying" });
            throw err;
          }
          committed = true;
          console.log(`relay #${a.id} commit ${c.txid}`);
          continue;
        }

        if (step === "reveal") {
          const st = await ensureSeen(row!.commitTxid!, row!.commitHex!);
          const confs = st.confirmed && st.block_height ? (await tipHeight()) - st.block_height + 1 : 0;
          // The reveal is mined one block later at the earliest, so it needs one confirmation fewer now.
          if (confs + 1 < COMMIT_CONFIRMATIONS) {
            await save({ detail: `Commit has ${confs} of ${COMMIT_CONFIRMATIONS} confirmations` });
            continue;
          }
          const r = buildReveal(w, e, { txid: row!.commitTxid!, value: BigInt(row!.commitValue!) }, w.address);
          await save({ status: "revealed", revealTxid: r.txid, revealHex: r.hex, detail: "Reveal broadcast; anchoring on Robinhood Chain" });
          await broadcast(r.hex);
          console.log(`relay #${a.id} reveal ${r.txid}`);
          row!.revealTxid = r.txid;
          row!.revealHex = r.hex;
        }

        await ensureSeen(row!.revealTxid!, row!.revealHex!);
        const hash = await o.send(`relay #${a.id}`, { address: o.registry, abi: runeOriginRegistryAbi, functionName: "fulfillRelay", args: [BigInt(a.id), `0x${row!.revealTxid}`] } as never);
        await save({ status: "fulfilled", fulfillTx: hash, detail: "Etched on Bitcoin and anchored on Robinhood Chain" });
      } catch (err) {
        console.error(`relay #${a.id}:`, err instanceof Error ? err.message : err);
      }
    }
  };
}
