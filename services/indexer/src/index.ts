import { createPublicClient, decodeEventLog, http, type Abi, type Address, type Log } from "viem";
import { db } from "@rune4663/db";
import {
  runeBlindBatchAbi, runeEditionsAbi, runeLaunchpadAbi, runeMirrorTokenAbi, runeMirrorVaultAbi,
  runeOriginPassAbi, runeOriginRegistryAbi, runePQVaultAbi, runeRewardRoundsAbi,
} from "@rune4663/contracts/abi";
import { CHAIN_ID, deployment, env } from "./env.ts";
import { apply, type Decoded } from "./handlers.ts";
import { startWorkers } from "./workers.ts";

const client = createPublicClient({ transport: http(env.RPC_URL, { retryCount: 3, timeout: 20_000 }) });
const C = deployment.contracts;
const SOURCES: Record<string, { source: Decoded["source"]; abi: Abi }> = {
  [C.registry.proxy]: { source: "registry", abi: runeOriginRegistryAbi },
  [C.launchpad.proxy]: { source: "launchpad", abi: runeLaunchpadAbi },
  [C.batch.proxy]: { source: "batch", abi: runeBlindBatchAbi },
  [C.pass.proxy]: { source: "pass", abi: runeOriginPassAbi },
  [C.vault.proxy]: { source: "vault", abi: runeMirrorVaultAbi },
  [C.rewards.proxy]: { source: "rewards", abi: runeRewardRoundsAbi },
  [C.pqVault.proxy]: { source: "pqVault", abi: runePQVaultAbi },
  [C.editions.proxy]: { source: "editions", abi: runeEditionsAbi },
};
// Contract-held balances are curve/vault inventory, not holders.
const SYSTEM = new Set<string>([C.launchpad.proxy, C.vault.proxy, C.batch.proxy, C.pqVault.proxy, C.editions.proxy]);
const CURSOR = `${env.NETWORK}:${CHAIN_ID}`;

function decode(log: Log): Decoded | null {
  const addr = log.address.toLowerCase();
  const src = SOURCES[addr] ?? { source: "token" as const, abi: runeMirrorTokenAbi as Abi };
  try {
    const d = decodeEventLog({ abi: src.abi, data: log.data, topics: log.topics, strict: true });
    return { source: src.source, address: addr as Address, eventName: String(d.eventName), args: (d.args ?? {}) as Record<string, unknown> };
  } catch {
    return null;
  }
}

const blockTimes = new Map<bigint, Date>();
async function timeOf(n: bigint): Promise<Date> {
  const hit = blockTimes.get(n);
  if (hit) return hit;
  const b = await client.getBlock({ blockNumber: n });
  const t = new Date(Number(b.timestamp) * 1000);
  if (blockTimes.size > 5000) blockTimes.clear();
  blockTimes.set(n, t);
  return t;
}

async function processRange(from: bigint, to: bigint, tokens: Map<string, number>) {
  const core = await client.getLogs({ address: Object.keys(SOURCES) as Address[], fromBlock: from, toBlock: to });
  const known = [...tokens.keys()] as Address[];
  const tokenLogs = known.length ? await client.getLogs({ address: known, fromBlock: from, toBlock: to }) : [];
  let logs = [...core, ...tokenLogs];

  // A mirror launched inside this range may already have transfers in the same range.
  const launched = core.map(decode).filter((d) => d?.eventName === "MarketLaunched" && d.source === "launchpad").map((d) => String(d!.args.token).toLowerCase()) as Address[];
  // Native markets report the launchpad itself as token; its logs are already in `core`.
  const fresh = launched.filter((t) => !tokens.has(t) && !SOURCES[t]);
  if (fresh.length) logs = logs.concat(await client.getLogs({ address: fresh, fromBlock: from, toBlock: to }));
  logs.sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex! - b.logIndex! : a.blockNumber! < b.blockNumber! ? -1 : 1));

  const times = new Map<bigint, Date>();
  for (const l of logs) if (!times.has(l.blockNumber!)) times.set(l.blockNumber!, await timeOf(l.blockNumber!));

  // Work on a copy so a failed transaction leaves the token map untouched for the retry.
  const staged = new Map(tokens);
  await db().$transaction(
    async (tx) => {
      for (const l of logs) {
        const d = decode(l);
        if (!d) continue;
        await apply({ tx, txHash: l.transactionHash!, logIndex: l.logIndex!, blockNumber: l.blockNumber!, time: times.get(l.blockNumber!)!, system: SYSTEM }, d, staged);
      }
      await tx.indexerCursor.upsert({ where: { key: CURSOR }, create: { key: CURSOR, lastBlock: to }, update: { lastBlock: to } });
    },
    { timeout: 120_000 },
  );
  for (const [k, v] of staged) tokens.set(k, v);
  return logs.length;
}

async function loop() {
  const chainId = await client.getChainId();
  if (chainId !== CHAIN_ID) throw new Error(`RPC chain ${chainId} does not match ${CHAIN_ID}`);
  const tokens = new Map((await db().market.findMany({ where: { native: false }, select: { token: true, artifactId: true } })).map((m) => [m.token, m.artifactId]));
  const cursor = await db().indexerCursor.findUnique({ where: { key: CURSOR } });
  let next = cursor ? cursor.lastBlock + 1n : BigInt(deployment.startBlock);
  console.log(`indexer ${env.NETWORK} chain=${chainId} from=${next} tokens=${tokens.size}`);

  for (;;) {
    try {
      const head = await client.getBlockNumber();
      if (next > head) {
        await new Promise((r) => setTimeout(r, env.POLL_MS));
        continue;
      }
      const to = next + BigInt(env.CHUNK_BLOCKS) - 1n > head ? head : next + BigInt(env.CHUNK_BLOCKS) - 1n;
      const n = await processRange(next, to, tokens);
      if (n) console.log(`indexed ${n} logs in ${next}..${to}`);
      next = to + 1n;
    } catch (err) {
      console.error("indexer error:", err instanceof Error ? err.message : err);
      await new Promise((r) => setTimeout(r, env.POLL_MS * 3));
    }
  }
}

if (env.WORKERS === "on") startWorkers();
await loop();
