import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { db } from "@rune4663/db";
import { checkEtching, configureBitcoin, tipHeight } from "@rune4663/core/bitcoin";
import { runeEditionsAbi, runeLaunchpadAbi, runeOriginPassAbi, runeOriginRegistryAbi, runeRewardRoundsAbi } from "@rune4663/contracts/abi";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { decodeEventLog } from "viem";
import { allocate } from "./rewards.ts";
import { relayWorker } from "./relay.ts";
import { buildTree } from "@rune4663/zk/tree";
import { BTC_CONFIRMATIONS, CHAIN_ID, deployment, env } from "./env.ts";

const account = privateKeyToAccount(env.OPERATOR_PRIVATE_KEY as Hex);
const chain = { id: CHAIN_ID, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [env.RPC_URL] } } } as const;
const pub = createPublicClient({ chain, transport: http(env.RPC_URL) });
const wallet = createWalletClient({ chain, account, transport: http(env.RPC_URL) });
const C = deployment.contracts;

async function send(label: string, req: Parameters<typeof wallet.writeContract>[0]) {
  // Every operator transaction re-checks chain id and signer before broadcast.
  if ((await pub.getChainId()) !== CHAIN_ID) throw new Error("chain id changed");
  const { request } = await pub.simulateContract({ ...req, account } as never);
  const hash = await wallet.writeContract(request as never);
  const rc = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  console.log(`operator ${label} tx=${hash} status=${rc.status} gas=${rc.gasUsed} price=${rc.effectiveGasPrice}`);
  if (rc.status !== "success") throw new Error(`${label} reverted`);
  return hash;
}

/** Anchored artifacts: decode the runestone and verify on-chain once confirmations reach the target. */
async function etchTick() {
  const anchored = await db().artifact.findMany({ where: { state: "Anchored", etchTxid: { not: null } }, take: 20 });
  for (const a of anchored) {
    const r = await checkEtching(a.etchTxid!, { name: a.runeName, divisibility: a.divisibility, supply: BigInt(a.supply.toFixed(0)) * 10n ** BigInt(a.divisibility) }); // runestone supply is in base units
    await db().etchTracking.upsert({
      where: { artifactId: a.id },
      create: { artifactId: a.id, txid: a.etchTxid!, confirmations: r.confirmations, blockHeight: r.blockHeight, runestoneName: r.runestoneName, matches: r.matches, detail: r.detail },
      update: { confirmations: r.confirmations, blockHeight: r.blockHeight, runestoneName: r.runestoneName, matches: r.matches, detail: r.detail },
    });
    if (r.matches && r.runeId && r.runeId.tx >= 0 && r.confirmations >= BTC_CONFIRMATIONS) {
      const hash = await send(`verify #${a.id}`, { address: C.registry.proxy, abi: runeOriginRegistryAbi, functionName: "verify", args: [BigInt(a.id), BigInt(r.runeId.block), r.runeId.tx] } as never);
      await db().etchTracking.update({ where: { artifactId: a.id }, data: { verifyTx: hash } });
    }
  }
}

/**
 * Keeps RuneEditions.latestBtcHeight at the Bitcoin tip while any collection is active, so each mint
 * seeds from a block that is not mined yet, then posts that exact block once it exists.
 */
async function seedTick() {
  const latest = (await pub.readContract({ address: C.editions.proxy, abi: runeEditionsAbi, functionName: "latestBtcHeight" })) as bigint;
  const tip = BigInt(await tipHeight());
  if (tip <= latest) return;
  const waiting = await db().edition.findFirst({ where: { seedHeight: { gt: latest } }, orderBy: { seedHeight: "asc" } });
  let height: bigint | null = waiting ? waiting.seedHeight : null;
  if (height == null) {
    const markets = await db().market.findMany({ where: { native: false }, select: { artifactId: true } });
    const active = await Promise.all(
      markets.map(async (m) => ((await pub.readContract({ address: C.editions.proxy, abi: runeEditionsAbi, functionName: "collections", args: [BigInt(m.artifactId)] })) as readonly [bigint, number, number, boolean])[3]),
    );
    if (!active.some(Boolean)) return;
    height = tip;
  }
  if (height > tip) return;
  const res = await fetch(`${env.BITCOIN_API_URL}/block-height/${height}`, { signal: AbortSignal.timeout(8000) });
  const hash = (await res.text()).trim();
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("bad block hash");
  await send(`btc block ${height}`, { address: C.editions.proxy, abi: runeEditionsAbi, functionName: "postBtcBlock", args: [height, `0x${hash}`] } as never);
}

let lastRootAt = 0;
/** Publishes a new Origin Pass root when new commitments were issued, at most every 10 minutes. */
async function rootTick() {
  if (Date.now() - lastRootAt < 10 * 60_000) return;
  const leaves = await db().originPassLeaf.findMany({ orderBy: { index: "asc" } });
  const published = (await pub.readContract({ address: C.pass.proxy, abi: runeOriginPassAbi, functionName: "issuedCount" })) as bigint;
  if (!leaves.length || BigInt(leaves.length) === published) return;
  const { root } = buildTree(leaves.map((l) => BigInt(l.commitment)));
  const rule = env.NETWORK === "mainnet" ? "Bitcoin mainnet: wallet with a confirmed UTXO, BIP-322 signed" : "Bitcoin Signet: wallet with a confirmed UTXO, BIP-322 signed";
  await send(`pass root (${leaves.length})`, { address: C.pass.proxy, abi: runeOriginPassAbi, functionName: "publishRoot", args: [root, BigInt(leaves.length), rule] } as never);
  lastRootAt = Date.now();
}

const REWARD_EVERY_MS = env.NETWORK === "mainnet" ? 24 * 3600_000 : 30 * 60_000;
const MIN_HOLD_SECONDS = env.NETWORK === "mainnet" ? 24 * 3600 : 600;
const MIN_POOL_WEI = env.NETWORK === "mainnet" ? 10n ** 15n : 10n ** 12n;
let lastRewardsAt = 0;

/** Sweeps accrued holder fees into the pool and posts a Merkle round weighted by balance × time held. */
async function rewardTick() {
  if (Date.now() - lastRewardsAt < REWARD_EVERY_MS) return;
  lastRewardsAt = Date.now();
  const markets = await db().market.findMany({ where: { rewardShareBps: { gt: 0 }, tradeCount: { gt: 0 } } });
  for (const m of markets) {
    // The last round lives in the DB, so a restart does not post an extra round.
    const last = await db().rewardRound.findFirst({ where: { artifactId: m.artifactId }, orderBy: { postedAt: "desc" }, select: { postedAt: true } });
    if (last && Date.now() - last.postedAt.getTime() < REWARD_EVERY_MS) continue;
    try {
      await send(`sweep #${m.artifactId}`, { address: C.launchpad.proxy, abi: runeLaunchpadAbi, functionName: "sweepRewards", args: [BigInt(m.artifactId)] } as never);
    } catch {
      /* nothing accrued since the last sweep */
    }
    const pool = (await pub.readContract({ address: C.rewards.proxy, abi: runeRewardRoundsAbi, functionName: "pool", args: [BigInt(m.artifactId)] })) as bigint;
    if (pool < MIN_POOL_WEI) continue;
    // Chain time, not wall time: hold durations must match what the contracts saw.
    const now = Number((await pub.getBlock()).timestamp) * 1000;
    const holders = await db().holder.findMany({ where: { artifactId: m.artifactId, balance: { gt: 0 }, heldSince: { lte: new Date(now - MIN_HOLD_SECONDS * 1000) } } });
    const alloc = allocate(holders.map((h) => ({ address: h.address, balance: BigInt(h.balance.toFixed(0)), heldSeconds: Math.floor((now - h.heldSince!.getTime()) / 1000) })), pool);
    if (!alloc.rows.length) continue;
    const tree = StandardMerkleTree.of(alloc.rows.map((r) => [r.address, r.amount.toString()]), ["address", "uint256"]);
    const round = {
      artifactId: BigInt(m.artifactId), merkleRoot: tree.root as `0x${string}`, total: alloc.total, claimed: 0n,
      snapshotBlock: await pub.getBlockNumber(), claimDeadline: BigInt(Math.floor(now / 1000) + 30 * 86400),
      minHoldSeconds: MIN_HOLD_SECONDS, holders: alloc.rows.length, capPerHolder: alloc.cap, minPayout: alloc.minPayout, closed: false,
    };
    const hash = await send(`round #${m.artifactId}`, { address: C.rewards.proxy, abi: runeRewardRoundsAbi, functionName: "postRound", args: [round] } as never);
    const rc = await pub.getTransactionReceipt({ hash });
    for (const log of rc.logs) {
      try {
        const d = decodeEventLog({ abi: runeRewardRoundsAbi, data: log.data, topics: log.topics });
        if (d.eventName !== "RoundPosted") continue;
        const id = Number((d.args as { roundId: bigint }).roundId);
        const data = { artifactId: m.artifactId, merkleRoot: tree.root, total: alloc.total.toString(), holders: alloc.rows.length, snapshotBlock: round.snapshotBlock, minHoldSeconds: MIN_HOLD_SECONDS, capPerHolder: alloc.cap.toString(), minPayout: alloc.minPayout.toString(), claimDeadline: new Date(Number(round.claimDeadline) * 1000), txHash: hash, postedAt: new Date() };
        await db().rewardRound.upsert({ where: { id }, create: { id, ...data, tree: tree.dump() as never }, update: { tree: tree.dump() as never } });
      } catch {
        /* not a rewards log */
      }
    }
  }
}

export function startWorkers() {
  configureBitcoin(env.BITCOIN_API_URL, env.NETWORK === "mainnet" ? "mainnet" : "Signet");
  const run = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      console.error(`worker ${name}:`, err instanceof Error ? err.message : err);
    }
  };
  const relayTick = env.BTC_RELAY_WIF
    ? relayWorker({ pub: pub as never, send: send as never, wif: env.BTC_RELAY_WIF, network: env.NETWORK === "mainnet" ? "mainnet" : "signet", registry: C.registry.proxy })
    : null;
  if (!relayTick) console.log("relay: BTC_RELAY_WIF unset, ETH-funded etching is off");
  const tick = async () => {
    if (relayTick) await run("relay", relayTick);
    await run("etch", etchTick);
    await run("seed", seedTick);
    await run("root", rootTick);
    await run("rewards", rewardTick);
    setTimeout(tick, 60_000);
  };
  setTimeout(tick, 5_000);
}
