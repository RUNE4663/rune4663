import { expect } from "chai";
import * as snarkjs from "snarkjs";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { buildTree, commitmentOf, nullifierHashOf, randomField } from "@rune4663/zk/tree";
import { ethers, networkHelpers, suite, up, launched, verifiedArtifact, charter } from "./fixture.js";

const WASM = "../zk/build/origin_pass_js/origin_pass.wasm";
const ZKEY = "../zk/build/origin_pass.zkey";
type Proof = { root: bigint; nullifierHash: bigint; a: [bigint, bigint]; b: [[bigint, bigint], [bigint, bigint]]; c: [bigint, bigint] };
const EMPTY_PROOF: Proof = { root: 0n, nullifierHash: 0n, a: [0n, 0n], b: [[0n, 0n], [0n, 0n]], c: [0n, 0n] };

type S = Awaited<ReturnType<typeof suite>>;

async function passProof(s: S, scope: bigint, account: string, ids: { nullifier: bigint; trapdoor: bigint }[], index: number): Promise<Proof> {
  const tree = buildTree(ids.map((i) => commitmentOf(i.nullifier, i.trapdoor)));
  const { pathElements, pathIndices } = tree.proof(index);
  const signal = await s.pass.getFunction("signalOf")(account);
  const { proof } = await snarkjs.groth16.fullProve(
    { root: tree.root, nullifierHash: nullifierHashOf(ids[index]!.nullifier, scope), scope, signal_: signal, nullifier: ids[index]!.nullifier, trapdoor: ids[index]!.trapdoor, pathElements, pathIndices },
    WASM,
    ZKEY,
  );
  return {
    root: tree.root,
    nullifierHash: nullifierHashOf(ids[index]!.nullifier, scope),
    a: [proof.pi_a[0], proof.pi_a[1]],
    b: [[proof.pi_b[0][1], proof.pi_b[0][0]], [proof.pi_b[1][1], proof.pi_b[1][0]]],
    c: [proof.pi_c[0], proof.pi_c[1]],
  };
}

const commitmentHash = (id: bigint, account: string, amount: bigint, salt: string) =>
  ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "address", "uint256", "bytes32"], [id, account, amount, salt]));

// snarkjs keeps bn128 worker threads alive after proving; stop them so mocha can exit.
after(async () => {
  const g = globalThis as unknown as { curve_bn128?: { terminate: () => Promise<void> } };
  await g.curve_bn128?.terminate();
});

describe("RuneBlindBatch", () => {
  it("clears every revealed commitment at one price, refunds the rest", async () => {
    const s = await suite();
    const cap = ethers.parseEther("1");
    const { id, token } = await launched(s, { batchSeconds: 3000, antiSnipeMaxEth: cap });
    await expect(s.launchpad.connect(s.bob).getFunction("buy")(id, 0, { value: 1000n })).to.be.revertedWithCustomError(s.launchpad, "TradingNotOpen");

    const saltA = ethers.id("a"), saltB = ethers.id("b"), saltC = ethers.id("c");
    // Alice's commit carries the web app's sealed-bid note (1184 bytes) as trailing calldata; the ABI decoder ignores it.
    const call = await s.batch.getFunction("commit").populateTransaction(id, commitmentHash(id, s.alice.address, ethers.parseEther("0.3"), saltA), EMPTY_PROOF);
    await s.alice.sendTransaction({ to: call.to, data: ethers.concat([call.data, "0x52424231", ethers.randomBytes(1180)]), value: ethers.parseEther("0.5") });
    await s.batch.connect(s.bob).getFunction("commit")(id, commitmentHash(id, s.bob.address, ethers.parseEther("0.6"), saltB), EMPTY_PROOF, { value: ethers.parseEther("0.6") });
    await s.batch.connect(s.carol).getFunction("commit")(id, commitmentHash(id, s.carol.address, ethers.parseEther("0.1"), saltC), EMPTY_PROOF, { value: ethers.parseEther("0.1") });
    await expect(s.batch.connect(s.alice).getFunction("commit")(id, ethers.id("x"), EMPTY_PROOF, { value: 1n })).to.be.revertedWithCustomError(s.batch, "AlreadyCommitted");
    await expect(s.batch.connect(s.alice).getFunction("reveal")(id, ethers.parseEther("0.3"), saltA)).to.be.revertedWithCustomError(s.batch, "WrongPhase");

    await networkHelpers.time.increase(2000);
    await expect(s.batch.connect(s.alice).getFunction("reveal")(id, ethers.parseEther("0.4"), saltA)).to.be.revertedWithCustomError(s.batch, "BadReveal");
    await s.batch.connect(s.alice).getFunction("reveal")(id, ethers.parseEther("0.3"), saltA);
    await s.batch.connect(s.bob).getFunction("reveal")(id, ethers.parseEther("0.6"), saltB);
    await expect(s.batch.getFunction("settle")(id)).to.be.revertedWithCustomError(s.batch, "WrongPhase");

    await networkHelpers.time.increase(1001);
    await s.batch.getFunction("settle")(id);
    const b = await s.batch.getFunction("batches")(id);
    expect(b.totalRevealed).to.equal(ethers.parseEther("0.9"));

    await expect(s.batch.connect(s.alice).getFunction("claim")(id)).to.changeEtherBalance(ethers, s.alice, ethers.parseEther("0.2"), { includeFee: false });
    await s.batch.connect(s.bob).getFunction("claim")(id);
    await expect(s.batch.connect(s.carol).getFunction("claim")(id)).to.changeEtherBalance(ethers, s.carol, ethers.parseEther("0.1"), { includeFee: false });
    const ta = await token.balanceOf(s.alice.address);
    const tb = await token.balanceOf(s.bob.address);
    expect(tb).to.be.closeTo(ta * 2n, 2n);
    expect(await token.balanceOf(s.carol.address)).to.equal(0n);
    await expect(s.batch.connect(s.alice).getFunction("claim")(id)).to.be.revertedWithCustomError(s.batch, "InvalidInput");

    await s.launchpad.connect(s.carol).getFunction("buy")(id, 0, { value: ethers.parseEther("0.5") });
  });

  it("gates commitments with a real Groth16 Origin Pass proof and burns the nullifier", async function () {
    this.timeout(120_000);
    const s = await suite();
    const ids = [0, 1, 2].map(() => ({ nullifier: randomField(), trapdoor: randomField() }));
    const tree = buildTree(ids.map((i) => commitmentOf(i.nullifier, i.trapdoor)));
    await s.pass.getFunction("publishRoot")(tree.root, 3n, "signet test snapshot");
    const { id } = await launched(s, { batchSeconds: 3000, antiSnipeMaxEth: ethers.parseEther("1"), batchRequirePass: true });

    const scope = await s.pass.getFunction("scopeOf")(await s.batch.getAddress(), id);
    const proof = await passProof(s, scope, s.alice.address, ids, 1);
    await expect(s.batch.connect(s.bob).getFunction("commit")(id, ethers.id("c"), proof, { value: 1000n })).to.be.revertedWithCustomError(s.pass, "InvalidProof");
    await expect(s.batch.connect(s.alice).getFunction("commit")(id, ethers.id("c"), EMPTY_PROOF, { value: 1000n })).to.be.revertedWithCustomError(s.pass, "UnknownRoot");
    await s.batch.connect(s.alice).getFunction("commit")(id, ethers.id("c"), proof, { value: 1000n });
    const proofBob = await passProof(s, scope, s.bob.address, ids, 1);
    await expect(s.batch.connect(s.bob).getFunction("commit")(id, ethers.id("d"), proofBob, { value: 1000n })).to.be.revertedWithCustomError(s.pass, "NullifierUsed");

    const direct = await passProof(s, await s.pass.getFunction("scopeOf")(await s.pass.getAddress(), 0n), s.carol.address, ids, 2);
    await expect(s.pass.connect(s.carol).getFunction("claim")(direct)).to.emit(s.pass, "PassUsed");
  });
});

describe("RuneMirrorVault", () => {
  it("releases deposits once, burns on return and attests reserves", async () => {
    const s = await suite();
    const { id, token } = await launched(s);
    await s.launchpad.connect(s.creator).getFunction("buy")(id, 0, { value: ethers.parseEther("0.5") });
    const vaultAddr = await s.vault.getAddress();
    const inv = (await token.balanceOf(s.creator.address)) / 2n;
    await token.connect(s.creator).getFunction("approve")(vaultAddr, inv);
    await s.vault.connect(s.creator).getFunction("fundInventory")(await token.getAddress(), inv);

    await s.vault.getFunction("releaseDeposit")(await token.getAddress(), s.alice.address, 1000n, ethers.id("btcdep"), 0);
    await expect(s.vault.getFunction("releaseDeposit")(await token.getAddress(), s.alice.address, 1000n, ethers.id("btcdep"), 0)).to.be.revertedWithCustomError(s.vault, "Duplicate");
    expect(await token.balanceOf(s.alice.address)).to.equal(1000n);

    const supply = await token.totalSupply();
    await token.connect(s.alice).getFunction("approve")(vaultAddr, 600n);
    await s.vault.connect(s.alice).getFunction("requestReturn")(await token.getAddress(), 600n, "tb1qreturnaddress000000000000");
    await s.vault.getFunction("fulfillReturn")(1n, ethers.id("payout"));
    expect(await token.totalSupply()).to.equal(supply - 600n);

    await token.connect(s.alice).getFunction("approve")(vaultAddr, 400n);
    await s.vault.connect(s.alice).getFunction("requestReturn")(await token.getAddress(), 400n, "tb1qreturnaddress000000000000");
    await expect(s.vault.connect(s.alice).getFunction("cancelReturn")(2n)).to.be.revertedWithCustomError(s.vault, "BadStatus");
    await networkHelpers.time.increase(3 * 24 * 3600);
    await s.vault.connect(s.alice).getFunction("cancelReturn")(2n);
    expect(await token.balanceOf(s.alice.address)).to.equal(400n);

    await expect(s.vault.getFunction("attestReserve")(await token.getAddress(), 5_000n, 230_100n)).to.emit(s.vault, "ReserveAttested");
    const fake = await (await ethers.getContractFactory("RuneMirrorToken")).deploy();
    await expect(s.vault.getFunction("fundInventory")(await fake.getAddress(), 1n)).to.be.revert(ethers);
  });
});

describe("RuneRewardRounds", () => {
  it("pays Merkle claims once and returns leftovers to the pool", async () => {
    const s = await suite();
    await s.rewards.getFunction("fund")(7n, { value: ethers.parseEther("1") });
    const tree = StandardMerkleTree.of([[s.alice.address, ethers.parseEther("0.3")], [s.bob.address, ethers.parseEther("0.2")]], ["address", "uint256"]);
    const deadline = BigInt(await networkHelpers.time.latest()) + 86_400n;
    const round = { artifactId: 7n, merkleRoot: tree.root, total: ethers.parseEther("0.5"), claimed: 0n, snapshotBlock: 1n, claimDeadline: deadline, minHoldSeconds: 3600, holders: 2, capPerHolder: ethers.parseEther("0.3"), minPayout: 1n, closed: false };
    await expect(s.rewards.connect(s.alice).getFunction("postRound")(round)).to.be.revertedWithCustomError(s.rewards, "AccessControlUnauthorizedAccount");
    await s.rewards.getFunction("postRound")(round);
    const pa = tree.getProof([s.alice.address, ethers.parseEther("0.3")]);
    await expect(s.rewards.connect(s.alice).getFunction("claim")(1n, ethers.parseEther("0.3"), pa)).to.changeEtherBalance(ethers, s.alice, ethers.parseEther("0.3"), { includeFee: false });
    await expect(s.rewards.connect(s.alice).getFunction("claim")(1n, ethers.parseEther("0.3"), pa)).to.be.revertedWithCustomError(s.rewards, "NotClaimable");
    await expect(s.rewards.connect(s.bob).getFunction("claim")(1n, ethers.parseEther("0.3"), pa)).to.be.revertedWithCustomError(s.rewards, "NotClaimable");
    await networkHelpers.time.increase(86_401);
    await s.rewards.getFunction("closeRound")(1n);
    expect(await s.rewards.getFunction("pool")(7n)).to.equal(ethers.parseEther("0.7"));
  });
});

describe("RunePQVault", () => {
  async function attest(s: S, types: Record<string, { name: string; type: string }[]>, value: Record<string, unknown>) {
    const domain = { name: "RUNE4663 PQ Vault", version: "1", chainId: (await ethers.provider.getNetwork()).chainId, verifyingContract: await s.pqVault.getAddress() };
    return s.admin.signTypedData(domain, types, value);
  }
  const W = { Withdraw: [{ name: "owner", type: "address" }, { name: "token", type: "address" }, { name: "amount", type: "uint256" }, { name: "to", type: "address" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" }, { name: "pqKeyHash", type: "bytes32" }] };
  const R = { Recover: [{ name: "accountId", type: "uint256" }, { name: "newOwner", type: "address" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" }, { name: "pqKeyHash", type: "bytes32" }] };

  it("needs the owner plus a verifier attestation bound to the PQ key", async () => {
    const s = await suite();
    const key = ethers.id("mldsa-pk");
    await s.pqVault.connect(s.alice).getFunction("registerKey")(key, "0x" + "ab".repeat(1100));
    await s.pqVault.connect(s.alice).getFunction("deposit")(ethers.ZeroAddress, ethers.parseEther("1"), { value: ethers.parseEther("1") });
    const deadline = BigInt(await networkHelpers.time.latest()) + 600n;
    const v = { owner: s.alice.address, token: ethers.ZeroAddress, amount: ethers.parseEther("0.4"), to: s.bob.address, nonce: 0n, deadline, pqKeyHash: key };
    const sig = await attest(s, W, v);
    const forged = await s.carol.signTypedData({ name: "RUNE4663 PQ Vault", version: "1", chainId: 31337n, verifyingContract: await s.pqVault.getAddress() }, W, v);
    await expect(s.pqVault.connect(s.alice).getFunction("withdraw")(v.token, v.amount, v.to, deadline, forged)).to.be.revertedWithCustomError(s.pqVault, "BadAttestation");
    await expect(s.pqVault.connect(s.bob).getFunction("withdraw")(v.token, v.amount, v.to, deadline, sig)).to.be.revertedWithCustomError(s.pqVault, "NoAccount");
    await expect(s.pqVault.connect(s.alice).getFunction("withdraw")(v.token, v.amount, v.to, deadline, sig)).to.changeEtherBalance(ethers, s.bob, v.amount);
    await expect(s.pqVault.connect(s.alice).getFunction("withdraw")(v.token, v.amount, v.to, deadline, sig)).to.be.revertedWithCustomError(s.pqVault, "BadAttestation");
  });

  it("recovers to a new owner after the timelock, cancellable by the owner", async () => {
    const s = await suite();
    const key = ethers.id("mldsa-pk");
    await s.pqVault.connect(s.alice).getFunction("registerKey")(key, "0x01");
    const deadline = BigInt(await networkHelpers.time.latest()) + 600n;
    const sig0 = await attest(s, R, { accountId: 1n, newOwner: s.carol.address, nonce: 0n, deadline, pqKeyHash: key });
    await s.pqVault.getFunction("startRecovery")(1n, s.carol.address, deadline, sig0);
    await s.pqVault.connect(s.alice).getFunction("cancelRecovery")();
    const sig1 = await attest(s, R, { accountId: 1n, newOwner: s.carol.address, nonce: 1n, deadline, pqKeyHash: key });
    await s.pqVault.getFunction("startRecovery")(1n, s.carol.address, deadline, sig1);
    await expect(s.pqVault.getFunction("finalizeRecovery")(1n)).to.be.revertedWithCustomError(s.pqVault, "NotReady");
    await networkHelpers.time.increase(2 * 24 * 3600);
    await s.pqVault.getFunction("finalizeRecovery")(1n);
    expect(await s.pqVault.getFunction("accountOf")(s.carol.address)).to.equal(1n);
    expect(await s.pqVault.getFunction("accountOf")(s.alice.address)).to.equal(0n);
  });
});

describe("RuneEditions", () => {
  it("burns mirror tokens to mint, seeds traits from a later Bitcoin block, trades at 0% fee", async () => {
    const s = await suite();
    const { id, token } = await launched(s);
    await s.launchpad.connect(s.alice).getFunction("buy")(id, 0, { value: ethers.parseEther("0.2") });
    await expect(s.editions.connect(s.alice).getFunction("configure")(id, 100n, 2)).to.be.revertedWithCustomError(s.editions, "NotCreator");
    await s.editions.connect(s.creator).getFunction("configure")(id, 100n, 2);
    await s.editions.getFunction("postBtcBlock")(230_500n, ethers.id("block-230500"));
    await token.connect(s.alice).getFunction("approve")(await s.editions.getAddress(), 300n);
    const supply = await token.totalSupply();
    await s.editions.connect(s.alice).getFunction("mint")(id);
    expect(await token.totalSupply()).to.equal(supply - 100n);
    expect(await s.editions.getFunction("seedOf")(1n)).to.equal(ethers.ZeroHash);
    await s.editions.getFunction("postBtcBlock")(230_501n, ethers.id("block-230501"));
    expect(await s.editions.getFunction("seedOf")(1n)).to.not.equal(ethers.ZeroHash);
    await s.editions.connect(s.alice).getFunction("mint")(id);
    await expect(s.editions.connect(s.alice).getFunction("mint")(id)).to.be.revertedWithCustomError(s.editions, "SoldOut");

    await s.editions.connect(s.alice).getFunction("list")(1n, ethers.parseEther("0.01"));
    await expect(s.editions.connect(s.bob).getFunction("buy")(1n, { value: ethers.parseEther("0.01") })).to.changeEtherBalance(ethers, s.alice, ethers.parseEther("0.01"));
    expect(await s.editions.getFunction("ownerOf")(1n)).to.equal(s.bob.address);
    await s.editions.connect(s.alice).getFunction("list")(2n, 5n);
    await s.editions.connect(s.alice).getFunction("transferFrom")(s.alice.address, s.carol.address, 2n);
    await expect(s.editions.connect(s.bob).getFunction("buy")(2n, { value: 5n })).to.be.revertedWithCustomError(s.editions, "NotListed");
  });
});

describe("Upgrades and initializers", () => {
  it("locks implementations, blocks re-init, upgrades only via UPGRADER_ROLE with storage checks", async () => {
    const s = await suite();
    const proxy = await s.launchpad.getAddress();
    const implAddr = await up.erc1967.getImplementationAddress(proxy);
    const impl = await ethers.getContractAt("RuneLaunchpad", implAddr);
    await expect(impl.initialize(s.alice.address, await s.registry.getAddress(), await s.tokenImpl.getAddress(), 1n)).to.be.revertedWithCustomError(impl, "InvalidInitialization");
    await expect(s.launchpad.getFunction("initialize")(s.alice.address, await s.registry.getAddress(), await s.tokenImpl.getAddress(), 1n)).to.be.revertedWithCustomError(s.launchpad, "InvalidInitialization");

    const { id } = await launched(s);
    await s.launchpad.connect(s.alice).getFunction("buy")(id, 0, { value: ethers.parseEther("0.1") });
    const before = await s.launchpad.getFunction("markets")(id);

    const V2 = await ethers.getContractFactory("RuneLaunchpadV2Mock");
    await up.validateUpgrade(proxy, V2, { kind: "uups" });
    let refused = false;
    await up.upgradeProxy(proxy, V2.connect(s.alice), { kind: "uups" }).catch(() => (refused = true));
    expect(refused).to.equal(true);
    const upgraded = await up.upgradeProxy(proxy, V2, { kind: "uups" });
    expect(await upgraded.getFunction("version")()).to.equal("2");
    expect((await upgraded.getFunction("markets")(id)).realEth).to.equal(before.realEth);

    for (const c of [s.registry, s.pass, s.batch, s.vault, s.rewards, s.pqVault, s.editions]) {
      const implOf = await up.erc1967.getImplementationAddress(await c.getAddress());
      expect(implOf).to.not.equal(await c.getAddress());
      await expect(c.connect(s.alice).getFunction("upgradeToAndCall")(implOf, "0x")).to.be.revert(ethers);
    }
  });

  it("rejects batch launches that skip the guards", async () => {
    const s = await suite();
    const id = await verifiedArtifact(s);
    await expect(s.launchpad.connect(s.creator).getFunction("launch")(id, charter({ batchSeconds: 3000, antiSnipeMaxEth: 1n, native: true }), 0)).to.be.revertedWithCustomError(s.launchpad, "InvalidInput");
    await expect(s.launchpad.connect(s.creator).getFunction("launch")(id, charter({ batchSeconds: 3000, antiSnipeMaxEth: 1n }), 0, { value: 1n })).to.be.revertedWithCustomError(s.launchpad, "InvalidInput");
    await expect(s.batch.getFunction("open")(id, 1n, 2n, 1n, false)).to.be.revertedWithCustomError(s.batch, "NotLaunchpad");
  });
});
