import "server-only";
import { encodeAbiParameters, keccak256, type Hex } from "viem";
import { C } from "@/lib/contracts";
import { STATES } from "@/lib/lifecycle";
import { publicClient } from "./chain";

let fee: { bps: number; at: number } | null = null;

/** PLATFORM_FEE_BPS read live from the launchpad proxy, cached for 10 minutes. */
export async function platformFeeBps(): Promise<number | null> {
  if (!C) return null;
  if (fee && Date.now() - fee.at < 600_000) return fee.bps;
  try {
    const bps = (await publicClient().readContract({ ...C.launchpad, functionName: "PLATFORM_FEE_BPS" })) as bigint;
    fee = { bps: Number(bps), at: Date.now() };
    return fee.bps;
  } catch {
    return fee?.bps ?? null;
  }
}

type Ev = { to: string; receipt: string; data: string; txHash: string };
type Step = Ev & { l1Block: bigint };

const l1Blocks = new Map<string, bigint>();
async function l1Block(txHash: string) {
  let n = l1Blocks.get(txHash);
  if (n == null) {
    const rc = (await publicClient().request({ method: "eth_getTransactionReceipt", params: [txHash as Hex] })) as { l1BlockNumber?: Hex; blockNumber: Hex } | null;
    if (!rc) throw new Error("receipt not found");
    n = BigInt(rc.l1BlockNumber ?? rc.blockNumber); // non-Arbitrum chains (local Hardhat) have no l1BlockNumber
    l1Blocks.set(txHash, n); // mined receipts never change
  }
  return n;
}

/**
 * Replays RuneOriginRegistry's receipt hash chain from indexed StateChanged events:
 * draft = keccak(chainId, id, Draft, creator); each step = keccak(prev, id, to, data, block.number).
 * Robinhood Chain is an Arbitrum chain, where Solidity's block.number is the L1 block, so each step
 * uses the receipt's l1BlockNumber, not the L2 block the log sits in.
 */
export function replayReceipts(chainId: number, id: number, creator: string, events: Step[]) {
  const [draft, ...steps] = events;
  if (!draft || draft.to !== "Draft") return null;
  let r = keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint8" }, { type: "address" }], [BigInt(chainId), BigInt(id), 0, creator as Hex]));
  const ok = [r.toLowerCase() === draft.receipt.toLowerCase()];
  for (const e of steps) {
    r = keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }, { type: "uint8" }, { type: "bytes32" }, { type: "uint256" }], [r, BigInt(id), STATES.indexOf(e.to as never), e.data as Hex, e.l1Block]));
    ok.push(r.toLowerCase() === e.receipt.toLowerCase());
  }
  return { head: r, steps: ok.length, allMatch: ok.every(Boolean) };
}

/** Receipt replay plus the live on-chain head, so a visitor sees the chain checked against the registry itself. */
export async function receiptProof(chainId: number, id: number, creator: string, events: Ev[]) {
  if (!C) return null;
  let steps: Step[];
  try {
    steps = await Promise.all(events.map(async (e) => ({ ...e, l1Block: await l1Block(e.txHash) })));
  } catch {
    return null;
  }
  const replay = replayReceipts(chainId, id, creator, steps);
  if (!replay) return null;
  let onchain: string | null = null;
  try {
    onchain = ((await publicClient().readContract({ ...C.registry, functionName: "artifact", args: [BigInt(id)] })) as { receipt: string }).receipt;
  } catch {
    /* RPC hiccup: show the replay alone */
  }
  return { ...replay, onchain, headMatches: onchain ? onchain.toLowerCase() === replay.head.toLowerCase() : null };
}
export type ReceiptProof = NonNullable<Awaited<ReturnType<typeof receiptProof>>>;
