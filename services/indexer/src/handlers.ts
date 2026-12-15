import type { Prisma } from "@rune4663/db";
import type { Address, Hex } from "viem";

export type Tx = Prisma.TransactionClient;
type State = "Draft" | "Anchored" | "Verified" | "Open" | "Flowing" | "Returned";
const STATES: State[] = ["Draft", "Anchored", "Verified", "Open", "Flowing", "Returned"];

export interface Ctx {
  tx: Tx;
  txHash: Hex;
  logIndex: number;
  blockNumber: bigint;
  time: Date;
  system: Set<string>;
}

export interface Decoded {
  source: "registry" | "launchpad" | "token" | "batch" | "pass" | "vault" | "rewards" | "pqVault" | "editions";
  address: Address;
  eventName: string;
  args: Record<string, unknown>;
}

const lc = (a: unknown) => String(a).toLowerCase();
const big = (v: unknown) => BigInt(v as bigint);
const dec = (v: unknown) => big(v).toString();
const id = (c: Ctx) => `${c.txHash}:${c.logIndex}`;

async function moveHolder(c: Ctx, artifactId: number, address: string, delta: bigint) {
  if (c.system.has(address) || address === "0x0000000000000000000000000000000000000000") return;
  const cur = await c.tx.holder.findUnique({ where: { artifactId_address: { artifactId, address } } });
  const before = cur ? BigInt(cur.balance.toFixed(0)) : 0n;
  const after = before + delta;
  if (after < 0n) throw new Error(`negative balance for ${address} in market ${artifactId}`);
  const heldSince = after === 0n ? null : before === 0n ? c.time : (cur?.heldSince ?? c.time);
  await c.tx.holder.upsert({
    where: { artifactId_address: { artifactId, address } },
    create: { artifactId, address, balance: after.toString(), heldSince },
    update: { balance: after.toString(), heldSince },
  });
}

/** Applies one decoded event to the read model. Returns a newly launched mirror token, if any. */
export async function apply(c: Ctx, e: Decoded, tokenToArtifact: Map<string, number>): Promise<Address | null> {
  const a = e.args;
  switch (`${e.source}.${e.eventName}`) {
    case "registry.ArtifactDrafted":
      await c.tx.artifact.create({
        data: { id: Number(a.id), creator: lc(a.creator), runeName: String(a.runeName), symbol: String(a.symbol), divisibility: Number(a.divisibility), supply: dec(a.supply), metadataURI: String(a.metadataURI), state: "Draft", receipt: "0x", draftTx: c.txHash, createdAt: c.time, updatedAt: c.time },
      });
      return null;
    case "registry.StateChanged": {
      const artifactId = Number(a.id);
      const to = STATES[Number(a.to)]!;
      const data = a.data as Hex;
      const patch: Prisma.ArtifactUpdateInput = { state: to, receipt: String(a.receipt), updatedAt: c.time };
      if (to === "Anchored") patch.etchTxid = data.slice(2);
      if (to === "Verified") {
        const v = BigInt(data);
        patch.runeBlock = v >> 32n;
        patch.runeTx = Number(v & 0xffffffffn);
      }
      if (to === "Open") patch.token = ("0x" + data.slice(-40)).toLowerCase();
      await c.tx.artifact.update({ where: { id: artifactId }, data: patch });
      await c.tx.artifactEvent.create({ data: { id: id(c), artifactId, fromState: STATES[Number(a.from)]!, toState: to, receipt: String(a.receipt), data, txHash: c.txHash, blockNumber: c.blockNumber, timestamp: c.time } });
      return null;
    }
    case "launchpad.MarketLaunched": {
      const ch = a.charter as { feeBps: number; rewardShareBps: number; antiSnipeSeconds: number; antiSnipeMaxEth: bigint; native: boolean; batchSeconds: number };
      const artifactId = Number(a.artifactId);
      const opens = new Date(c.time.getTime() + Number(ch.batchSeconds) * 1000);
      await c.tx.market.create({
        data: {
          artifactId, token: lc(a.token), creator: lc(a.creator), feeBps: Number(ch.feeBps), rewardShareBps: Number(ch.rewardShareBps),
          antiSnipeEnds: new Date(opens.getTime() + Number(ch.antiSnipeSeconds) * 1000), antiSnipeMaxEth: dec(ch.antiSnipeMaxEth), native: Boolean(ch.native),
          batchSeconds: Number(ch.batchSeconds), tradingOpensAt: opens, virtualEth: dec(a.virtualEth), supply: dec(a.supply), realEth: "0", tokenReserve: dec(a.supply),
          launchTx: c.txHash, launchedAt: c.time,
        },
      });
      if (ch.native) return null;
      tokenToArtifact.set(lc(a.token), artifactId);
      return lc(a.token) as Address;
    }
    case "launchpad.Trade": {
      const artifactId = Number(a.artifactId);
      const m = await c.tx.market.findUniqueOrThrow({ where: { artifactId } });
      await c.tx.trade.create({
        data: { id: id(c), artifactId, trader: lc(a.trader), isBuy: Boolean(a.isBuy), ethAmount: dec(a.ethAmount), tokenAmount: dec(a.tokenAmount), fee: dec(a.fee), ethReserve: dec(a.ethReserve), tokenReserve: dec(a.tokenReserve), txHash: c.txHash, blockNumber: c.blockNumber, timestamp: c.time },
      });
      await c.tx.market.update({
        where: { artifactId },
        data: { realEth: (big(a.ethReserve) - BigInt(m.virtualEth.toFixed(0))).toString(), tokenReserve: dec(a.tokenReserve), volumeEth: { increment: dec(a.ethAmount) }, feesEth: { increment: dec(a.fee) }, tradeCount: { increment: 1 } },
      });
      if (m.native) await moveHolder(c, artifactId, lc(a.trader), a.isBuy ? big(a.tokenAmount) : -big(a.tokenAmount));
      return null;
    }
    case "launchpad.NativeReturnRequested": {
      const artifactId = Number(a.artifactId);
      await moveHolder(c, artifactId, lc(a.holder), -big(a.amount));
      await c.tx.market.update({ where: { artifactId }, data: { supply: { decrement: dec(a.amount) } } });
      await c.tx.vaultEvent.create({ data: { id: id(c), token: `native:${artifactId}`, kind: "native-return", amount: dec(a.amount), account: lc(a.holder), txHash: c.txHash, timestamp: c.time } });
      return null;
    }
    case "launchpad.NativeReturnFulfilled":
      await c.tx.vaultEvent.create({ data: { id: id(c), token: "native", kind: "native-fulfilled", amount: "0", btcTxid: String(a.btcTxid).slice(2), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "token.Transfer": {
      const artifactId = tokenToArtifact.get(lc(e.address));
      if (artifactId == null) return null;
      await moveHolder(c, artifactId, lc(a.from), -big(a.value));
      await moveHolder(c, artifactId, lc(a.to), big(a.value));
      return null;
    }
    case "batch.BatchOpened":
      await c.tx.blindBatch.create({ data: { artifactId: Number(a.artifactId), commitEnd: new Date(Number(a.commitEnd) * 1000), revealEnd: new Date(Number(a.revealEnd) * 1000), walletCap: dec(a.walletCap), requirePass: Boolean(a.requirePass) } });
      return null;
    case "batch.Committed":
      await c.tx.blindBatch.update({ where: { artifactId: Number(a.artifactId) }, data: { participants: { increment: 1 }, totalDeposits: { increment: dec(a.deposit) } } });
      return null;
    case "batch.Revealed":
      await c.tx.blindBatch.update({ where: { artifactId: Number(a.artifactId) }, data: { revealedCount: { increment: 1 }, totalRevealed: { increment: dec(a.amount) } } });
      return null;
    case "batch.Settled":
      await c.tx.blindBatch.update({ where: { artifactId: Number(a.artifactId) }, data: { settled: true, tokensOut: dec(a.tokensOut), clearingPriceE18: dec(a.clearingPriceE18), settleTx: c.txHash } });
      return null;
    case "pass.RootPublished":
      await c.tx.originPassRoot.upsert({ where: { root: dec(a.root) }, create: { root: dec(a.root), issuedCount: Number(a.issuedCount), ruleSummary: String(a.ruleSummary), txHash: c.txHash, publishedAt: c.time }, update: {} });
      return null;
    case "pass.PassUsed":
      await c.tx.passUse.create({ data: { nullifierHash: dec(a.nullifierHash), scope: dec(a.scope), account: lc(a.signal), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "vault.InventoryFunded":
      await c.tx.vaultEvent.create({ data: { id: id(c), token: lc(a.token), kind: "inventory", amount: dec(a.amount), account: lc(a.from), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "vault.DepositReleased":
      await c.tx.vaultEvent.create({ data: { id: id(c), token: lc(a.token), kind: "deposit", amount: dec(a.amount), account: lc(a.to), btcTxid: String(a.btcTxid).slice(2), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "vault.ReturnRequested":
      await c.tx.vaultReturn.create({ data: { id: Number(a.id), token: lc(a.token), holder: lc(a.holder), amount: dec(a.amount), btcAddress: String(a.btcAddress), status: "Pending", createdAt: c.time, updatedAt: c.time, txHash: c.txHash } });
      return null;
    case "vault.ReturnFulfilled":
      await c.tx.vaultReturn.update({ where: { id: Number(a.id) }, data: { status: "Fulfilled", btcTxid: String(a.btcTxid).slice(2), updatedAt: c.time } });
      return null;
    case "vault.ReturnCancelled":
      await c.tx.vaultReturn.update({ where: { id: Number(a.id) }, data: { status: "Cancelled", updatedAt: c.time } });
      return null;
    case "vault.ReserveAttested":
      await c.tx.vaultEvent.create({ data: { id: id(c), token: lc(a.token), kind: "attest", amount: dec(a.btcReserve), btcHeight: big(a.btcHeight), circulating: dec(a.circulating), delta: dec(a.delta), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "rewards.RoundPosted":
      await c.tx.rewardRound.upsert({
        where: { id: Number(a.roundId) },
        create: { id: Number(a.roundId), artifactId: Number(a.artifactId), merkleRoot: String(a.merkleRoot), total: dec(a.total), holders: Number(a.holders), snapshotBlock: big(a.snapshotBlock), minHoldSeconds: Number(a.minHoldSeconds), capPerHolder: dec(a.capPerHolder), minPayout: dec(a.minPayout), claimDeadline: new Date(Number(a.claimDeadline) * 1000), txHash: c.txHash, postedAt: c.time },
        update: { txHash: c.txHash, postedAt: c.time },
      });
      return null;
    case "rewards.RewardClaimed":
      await c.tx.rewardClaim.create({ data: { id: id(c), roundId: Number(a.roundId), account: lc(a.account), amount: dec(a.amount), txHash: c.txHash, timestamp: c.time } });
      await c.tx.rewardRound.update({ where: { id: Number(a.roundId) }, data: { claimed: { increment: dec(a.amount) } } });
      return null;
    case "rewards.RoundClosed":
      await c.tx.rewardRound.update({ where: { id: Number(a.roundId) }, data: { closed: true } });
      return null;
    case "pqVault.KeyRegistered":
      await c.tx.pqAccount.upsert({
        where: { id: Number(a.accountId) },
        create: { id: Number(a.accountId), owner: lc(a.owner), pqKeyHash: String(a.pqKeyHash), recoveryHash: String(a.recoveryHash), recoveryBytes: (String(a.encryptedRecovery).length - 2) / 2, updatedAt: c.time },
        update: { pqKeyHash: String(a.pqKeyHash), recoveryHash: String(a.recoveryHash), recoveryBytes: (String(a.encryptedRecovery).length - 2) / 2, updatedAt: c.time },
      });
      await c.tx.pqEvent.create({ data: { id: id(c), accountId: Number(a.accountId), kind: "key", account: lc(a.owner), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "pqVault.Deposited":
    case "pqVault.Withdrawn":
      await c.tx.pqEvent.create({ data: { id: id(c), accountId: Number(a.accountId), kind: e.eventName === "Deposited" ? "deposit" : "withdraw", token: lc(a.token), amount: dec(a.amount), account: a.to ? lc(a.to) : null, txHash: c.txHash, timestamp: c.time } });
      return null;
    case "pqVault.RecoveryStarted":
      await c.tx.pqAccount.update({ where: { id: Number(a.accountId) }, data: { pendingOwner: lc(a.newOwner), updatedAt: c.time } });
      await c.tx.pqEvent.create({ data: { id: id(c), accountId: Number(a.accountId), kind: "recovery-start", account: lc(a.newOwner), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "pqVault.RecoveryCancelled":
      await c.tx.pqAccount.update({ where: { id: Number(a.accountId) }, data: { pendingOwner: null, updatedAt: c.time } });
      await c.tx.pqEvent.create({ data: { id: id(c), accountId: Number(a.accountId), kind: "recovery-cancel", txHash: c.txHash, timestamp: c.time } });
      return null;
    case "pqVault.RecoveryFinalized":
      await c.tx.pqAccount.update({ where: { id: Number(a.accountId) }, data: { owner: lc(a.newOwner), pendingOwner: null, updatedAt: c.time } });
      await c.tx.pqEvent.create({ data: { id: id(c), accountId: Number(a.accountId), kind: "recovery-final", account: lc(a.newOwner), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "editions.EditionMinted":
      await c.tx.edition.create({ data: { tokenId: Number(a.tokenId), artifactId: Number(a.artifactId), owner: lc(a.minter), serial: Number(a.serial), seedHeight: big(a.seedHeight), mintTx: c.txHash, mintedAt: c.time, updatedAt: c.time } });
      await c.tx.editionEvent.create({ data: { id: id(c), tokenId: Number(a.tokenId), kind: "mint", to: lc(a.minter), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "editions.Transfer":
      if (lc(a.from) === "0x0000000000000000000000000000000000000000") return null;
      await c.tx.edition.update({ where: { tokenId: Number(a.tokenId) }, data: { owner: lc(a.to), updatedAt: c.time } });
      await c.tx.editionEvent.create({ data: { id: id(c), tokenId: Number(a.tokenId), kind: "transfer", from: lc(a.from), to: lc(a.to), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "editions.Listed":
      await c.tx.edition.update({ where: { tokenId: Number(a.tokenId) }, data: { listingWei: dec(a.price), updatedAt: c.time } });
      await c.tx.editionEvent.create({ data: { id: id(c), tokenId: Number(a.tokenId), kind: "list", from: lc(a.seller), priceWei: dec(a.price), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "editions.Unlisted":
      await c.tx.edition.update({ where: { tokenId: Number(a.tokenId) }, data: { listingWei: null, updatedAt: c.time } });
      return null;
    case "editions.Sold":
      await c.tx.editionEvent.create({ data: { id: id(c), tokenId: Number(a.tokenId), kind: "sale", from: lc(a.seller), to: lc(a.buyer), priceWei: dec(a.price), txHash: c.txHash, timestamp: c.time } });
      return null;
    case "editions.BtcBlockPosted":
      await c.tx.btcBlock.create({ data: { height: Number(a.height), hash: String(a.blockHash).slice(2), txHash: c.txHash, postedAt: c.time } });
      return null;
    default:
      return null;
  }
}
