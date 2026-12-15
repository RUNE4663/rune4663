import "server-only";
import { db, Prisma } from "@rune4663/db";

const s = (d: Prisma.Decimal | null | undefined) => (d == null ? null : d.toFixed(0));

export async function getStats() {
  const [artifacts, markets, trades, holders, volume] = await Promise.all([
    db().artifact.count(),
    db().market.count(),
    db().trade.count(),
    db().holder.count({ where: { balance: { gt: 0 } } }),
    db().market.aggregate({ _sum: { volumeEth: true } }),
  ]);
  return { artifacts, markets, trades, holders, volumeWei: s(volume._sum.volumeEth) ?? "0" };
}

function marketView(m: Prisma.MarketGetPayload<{ include: { artifact: true } }>, holders: number) {
  const ethReserve = BigInt(m.virtualEth.toFixed(0)) + BigInt(m.realEth.toFixed(0));
  return {
    artifactId: m.artifactId,
    token: m.token,
    creator: m.creator,
    runeName: m.artifact.runeName,
    symbol: m.artifact.symbol,
    divisibility: m.artifact.divisibility,
    state: m.artifact.state,
    runeId: m.artifact.runeBlock != null ? `${m.artifact.runeBlock}:${m.artifact.runeTx}` : null,
    metadataURI: m.artifact.metadataURI,
    native: m.native,
    feeBps: m.feeBps,
    rewardShareBps: m.rewardShareBps,
    batchSeconds: m.batchSeconds,
    tradingOpensAt: m.tradingOpensAt.toISOString(),
    antiSnipeEnds: m.antiSnipeEnds.toISOString(),
    antiSnipeMaxEth: s(m.antiSnipeMaxEth)!,
    supply: s(m.supply)!,
    virtualEth: s(m.virtualEth)!,
    realEth: s(m.realEth)!,
    ethReserve: ethReserve.toString(),
    tokenReserve: s(m.tokenReserve)!,
    volumeEth: s(m.volumeEth)!,
    feesEth: s(m.feesEth)!,
    tradeCount: m.tradeCount,
    holders,
    launchedAt: m.launchedAt.toISOString(),
    launchTx: m.launchTx,
  };
}
export type MarketView = ReturnType<typeof marketView>;

async function holderCounts(ids: number[]) {
  const rows = await db().holder.groupBy({ by: ["artifactId"], where: { artifactId: { in: ids }, balance: { gt: 0 } }, _count: true });
  return new Map(rows.map((r) => [r.artifactId, r._count]));
}

export async function listMarkets() {
  const ms = await db().market.findMany({ include: { artifact: true }, orderBy: { launchedAt: "desc" }, take: 200 });
  const counts = await holderCounts(ms.map((m) => m.artifactId));
  return ms.map((m) => marketView(m, counts.get(m.artifactId) ?? 0));
}

export async function getMarket(id: number) {
  const m = await db().market.findUnique({ where: { artifactId: id }, include: { artifact: true } });
  if (!m) return null;
  return marketView(m, (await holderCounts([id])).get(id) ?? 0);
}

export async function getTrades(id: number | null, limit = 50) {
  const rows = await db().trade.findMany({ where: id == null ? {} : { artifactId: id }, orderBy: [{ blockNumber: "desc" }, { id: "desc" }], take: limit, include: { market: { include: { artifact: true } } } });
  return rows.map((t) => ({
    id: t.id,
    artifactId: t.artifactId,
    symbol: t.market.artifact.symbol,
    runeName: t.market.artifact.runeName,
    divisibility: t.market.artifact.divisibility,
    trader: t.trader,
    isBuy: t.isBuy,
    ethAmount: s(t.ethAmount)!,
    tokenAmount: s(t.tokenAmount)!,
    fee: s(t.fee)!,
    ethReserve: s(t.ethReserve)!,
    tokenReserve: s(t.tokenReserve)!,
    txHash: t.txHash,
    timestamp: t.timestamp.toISOString(),
  }));
}

export async function getHolders(id: number, limit = 50) {
  const rows = await db().holder.findMany({ where: { artifactId: id, balance: { gt: 0 } }, orderBy: { balance: "desc" }, take: limit });
  return rows.map((h) => ({ address: h.address, balance: s(h.balance)!, heldSince: h.heldSince?.toISOString() ?? null }));
}

/** OHLC candles from indexed trades; price = ETH reserve / token reserve after each trade. */
export async function getCandles(id: number, intervalSec: number, decimals: number) {
  const rows = await db().$queryRaw<{ bucket: Date; open: number; high: number; low: number; close: number; volume: number }[]>`
    WITH p AS (
      SELECT to_timestamp(floor(extract(epoch FROM "timestamp") / ${intervalSec}) * ${intervalSec}) AS bucket,
             "timestamp", "blockNumber", id,
             ("ethReserve" * power(10, ${decimals}) / NULLIF("tokenReserve", 0)) / 1e18 AS price,
             "ethAmount" / 1e18 AS eth
      FROM "Trade" WHERE "artifactId" = ${id}
    )
    SELECT bucket,
           (array_agg(price ORDER BY "blockNumber", id))[1]::float8 AS open,
           max(price)::float8 AS high, min(price)::float8 AS low,
           (array_agg(price ORDER BY "blockNumber" DESC, id DESC))[1]::float8 AS close,
           sum(eth)::float8 AS volume
    FROM p GROUP BY bucket ORDER BY bucket`;
  // Each candle opens at the previous close so a single-trade bucket still shows its move.
  let prev: number | null = null;
  return rows.map((r) => {
    const open = prev ?? r.open;
    prev = r.close;
    return { time: Math.floor(r.bucket.getTime() / 1000), open, high: Math.max(r.high, open), low: Math.min(r.low, open), close: r.close, volume: r.volume };
  });
}

export async function getPassport(id: number) {
  const a = await db().artifact.findUnique({ where: { id }, include: { events: { orderBy: { blockNumber: "asc" } }, etch: true } });
  if (!a) return null;
  const relay = await db().etchRelay.findUnique({ where: { artifactId: id }, select: { status: true, detail: true, feeRate: true, costSats: true, commitTxid: true, revealTxid: true, fulfillTx: true, amountWei: true, deadline: true, updatedAt: true } });
  const hash = /\/api\/v1\/metadata\/([0-9a-f]{40})\/json$/.exec(a.metadataURI)?.[1];
  const meta = hash ? await db().artifactMetadata.findUnique({ where: { hash }, select: { description: true, website: true, x: true, telegram: true, logoType: true, bannerType: true } }) : null;
  return {
    meta: meta && hash ? { hash, description: meta.description, website: meta.website, x: meta.x, telegram: meta.telegram, logo: meta.logoType ? `/api/v1/metadata/${hash}/logo` : null, banner: meta.bannerType ? `/api/v1/metadata/${hash}/banner` : null } : null,
    id: a.id,
    creator: a.creator,
    runeName: a.runeName,
    symbol: a.symbol,
    divisibility: a.divisibility,
    supply: s(a.supply)!,
    metadataURI: a.metadataURI,
    state: a.state,
    etchTxid: a.etchTxid,
    runeId: a.runeBlock != null ? `${a.runeBlock}:${a.runeTx}` : null,
    token: a.token,
    receipt: a.receipt,
    draftTx: a.draftTx,
    createdAt: a.createdAt.toISOString(),
    events: a.events.map((e) => ({ from: e.fromState, to: e.toState, receipt: e.receipt, data: e.data, txHash: e.txHash, timestamp: e.timestamp.toISOString() })),
    relay: relay ? { ...relay, amountWei: s(relay.amountWei)!, deadline: relay.deadline.toISOString(), updatedAt: relay.updatedAt.toISOString() } : null,
    etch: a.etch ? { txid: a.etch.txid, confirmations: a.etch.confirmations, blockHeight: a.etch.blockHeight, runestoneName: a.etch.runestoneName, matches: a.etch.matches, detail: a.etch.detail, verifyTx: a.etch.verifyTx, checkedAt: a.etch.checkedAt.toISOString() } : null,
  };
}
export type Passport = NonNullable<Awaited<ReturnType<typeof getPassport>>>;

export async function listArtifacts(limit = 100) {
  const rows = await db().artifact.findMany({ orderBy: { id: "desc" }, take: limit });
  return rows.map((a) => ({ id: a.id, runeName: a.runeName, symbol: a.symbol, state: a.state, creator: a.creator, runeId: a.runeBlock != null ? `${a.runeBlock}:${a.runeTx}` : null, createdAt: a.createdAt.toISOString() }));
}

export async function getLifecycleFeed(limit = 30) {
  const rows = await db().artifactEvent.findMany({ orderBy: { blockNumber: "desc" }, take: limit, include: { artifact: true } });
  return rows.map((e) => ({ id: e.id, artifactId: e.artifactId, runeName: e.artifact.runeName, to: e.toState, txHash: e.txHash, timestamp: e.timestamp.toISOString() }));
}

export async function getPortfolio(address: string) {
  const a = address.toLowerCase();
  const [holdings, trades, created, returns] = await Promise.all([
    db().holder.findMany({ where: { address: a, balance: { gt: 0 } }, include: { market: { include: { artifact: true } } } }),
    db().trade.findMany({ where: { trader: a }, orderBy: { blockNumber: "desc" }, take: 200, include: { market: { include: { artifact: true } } } }),
    db().artifact.findMany({ where: { creator: a }, orderBy: { id: "desc" } }),
    db().vaultReturn.findMany({ where: { holder: a }, orderBy: { id: "desc" } }),
  ]);
  return {
    holdings: holdings.map((h) => {
      const m = h.market;
      const ethReserve = BigInt(m.virtualEth.toFixed(0)) + BigInt(m.realEth.toFixed(0));
      const mine = trades.filter((t) => t.artifactId === h.artifactId);
      const spent = mine.filter((t) => t.isBuy).reduce((x, t) => x + BigInt(t.ethAmount.toFixed(0)), 0n);
      const received = mine.filter((t) => !t.isBuy).reduce((x, t) => x + BigInt(t.ethAmount.toFixed(0)), 0n);
      return { artifactId: h.artifactId, runeName: m.artifact.runeName, symbol: m.artifact.symbol, divisibility: m.artifact.divisibility, state: m.artifact.state, balance: s(h.balance)!, ethReserve: ethReserve.toString(), tokenReserve: s(m.tokenReserve)!, spentWei: spent.toString(), receivedWei: received.toString(), native: m.native };
    }),
    trades: trades.map((t) => ({ id: t.id, artifactId: t.artifactId, symbol: t.market.artifact.symbol, divisibility: t.market.artifact.divisibility, isBuy: t.isBuy, ethAmount: s(t.ethAmount)!, tokenAmount: s(t.tokenAmount)!, txHash: t.txHash, timestamp: t.timestamp.toISOString() })),
    created: created.map((c) => ({ id: c.id, runeName: c.runeName, symbol: c.symbol, state: c.state })),
    returns: returns.map((r) => ({ id: r.id, token: r.token, amount: s(r.amount)!, status: r.status, btcAddress: r.btcAddress, btcTxid: r.btcTxid, createdAt: r.createdAt.toISOString() })),
  };
}

export async function getBatch(id: number) {
  const b = await db().blindBatch.findUnique({ where: { artifactId: id } });
  if (!b) return null;
  return { commitEnd: b.commitEnd.toISOString(), revealEnd: b.revealEnd.toISOString(), walletCap: s(b.walletCap)!, requirePass: b.requirePass, participants: b.participants, revealedCount: b.revealedCount, totalDeposits: s(b.totalDeposits)!, totalRevealed: s(b.totalRevealed)!, tokensOut: s(b.tokensOut)!, clearingPriceE18: s(b.clearingPriceE18)!, settled: b.settled, settleTx: b.settleTx };
}
export type BatchView = NonNullable<Awaited<ReturnType<typeof getBatch>>>;

export async function getRewardRounds(id: number) {
  const rows = await db().rewardRound.findMany({ where: { artifactId: id }, orderBy: { id: "desc" }, take: 10 });
  return rows.map((r) => ({ id: r.id, total: s(r.total)!, claimed: s(r.claimed)!, holders: r.holders, minHoldSeconds: r.minHoldSeconds, capPerHolder: s(r.capPerHolder)!, claimDeadline: r.claimDeadline.toISOString(), closed: r.closed, txHash: r.txHash, postedAt: r.postedAt.toISOString() }));
}
export type RoundView = Awaited<ReturnType<typeof getRewardRounds>>[number];

/** Merkle proof for one holder in one round; the tree JSON is the OZ StandardMerkleTree dump the worker stored. */
export async function getRewardProof(roundId: number, address: string) {
  const r = await db().rewardRound.findUnique({ where: { id: roundId } });
  if (!r?.tree) return null;
  const { StandardMerkleTree } = await import("@openzeppelin/merkle-tree");
  const tree = StandardMerkleTree.load(r.tree as never);
  for (const [i, v] of tree.entries()) {
    if (String(v[0]).toLowerCase() === address.toLowerCase()) return { amount: String(v[1]), proof: tree.getProof(i) };
  }
  return null;
}
