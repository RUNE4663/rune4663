import "server-only";
import { db } from "@rune4663/db";
import { runeMirrorVaultAbi } from "@rune4663/contracts/abi";
import type { Address } from "viem";
import { network } from "@/config/networks";
import { publicClient } from "./chain";

/** Reconciliation view: on-chain ledgers per mirror plus the indexed request and attestation history. */
export async function vaultOverview() {
  const vault = network.deployment?.contracts.vault.proxy;
  const markets = await db().market.findMany({ where: { native: false }, include: { artifact: true }, orderBy: { artifactId: "asc" } });
  const ledgers = vault
    ? await Promise.all(
        markets.map(async (m) => {
          const [l, circ] = await Promise.all([
            publicClient().readContract({ address: vault, abi: runeMirrorVaultAbi, functionName: "ledgers", args: [m.token as Address] }) as Promise<readonly bigint[]>,
            publicClient().readContract({ address: vault, abi: runeMirrorVaultAbi, functionName: "circulating", args: [m.token as Address] }) as Promise<bigint>,
          ]);
          return { artifactId: m.artifactId, symbol: m.artifact.symbol, runeName: m.artifact.runeName, token: m.token, decimals: m.artifact.divisibility, inventory: l[0]!.toString(), pending: l[1]!.toString(), burned: l[2]!.toString(), released: l[3]!.toString(), btcReserve: l[4]!.toString(), btcHeight: Number(l[5]!), circulating: circ.toString() };
        }),
      )
    : [];
  const [returns, events] = await Promise.all([db().vaultReturn.findMany({ orderBy: { id: "desc" }, take: 50 }), db().vaultEvent.findMany({ orderBy: { timestamp: "desc" }, take: 50 })]);
  return {
    ledgers,
    returns: returns.map((r) => ({ id: r.id, token: r.token, holder: r.holder, amount: r.amount.toFixed(0), status: r.status, btcTxid: r.btcTxid, createdAt: r.createdAt.toISOString(), txHash: r.txHash })),
    events: events.map((e) => ({ id: e.id, token: e.token, kind: e.kind, amount: e.amount.toFixed(0), account: e.account, btcTxid: e.btcTxid, btcHeight: e.btcHeight?.toString() ?? null, delta: e.delta?.toFixed(0) ?? null, txHash: e.txHash, timestamp: e.timestamp.toISOString() })),
  };
}
