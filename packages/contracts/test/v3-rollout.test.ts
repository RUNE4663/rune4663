import { expect } from "chai";
import { ethers, networkHelpers, suite, up, launched } from "./fixture.js";
import { handover, PROXY_KEYS, UPGRADE_DELAY } from "../scripts/lib/rollout.js";

const EMPTY_PROOF = { root: 0n, nullifierHash: 0n, a: [0n, 0n] as [bigint, bigint], b: [[0n, 0n], [0n, 0n]] as [[bigint, bigint], [bigint, bigint]], c: [0n, 0n] as [bigint, bigint] };

describe("V3 rollout: pause switches", () => {
  it("pausing Blind Batch stops commits but never reveal, settle or claim", async () => {
    const s = await suite();
    const { id } = await launched(s, { batchSeconds: 3000, antiSnipeMaxEth: ethers.parseEther("1") });
    const salt = ethers.id("a");
    const commitment = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "address", "uint256", "bytes32"], [id, s.alice.address, ethers.parseEther("0.1"), salt]));
    await s.batch.connect(s.alice).getFunction("commit")(id, commitment, EMPTY_PROOF, { value: ethers.parseEther("0.15") });
    await expect(s.batch.connect(s.alice).getFunction("pause")()).to.be.revertedWithCustomError(s.batch, "AccessControlUnauthorizedAccount");
    await s.batch.getFunction("pause")();
    await expect(s.batch.connect(s.bob).getFunction("commit")(id, ethers.id("b"), EMPTY_PROOF, { value: 1n })).to.be.revertedWithCustomError(s.batch, "EnforcedPause");
    await networkHelpers.time.increase(2000);
    await s.batch.connect(s.alice).getFunction("reveal")(id, ethers.parseEther("0.1"), salt);
    await networkHelpers.time.increase(1001);
    await s.batch.getFunction("settle")(id);
    await expect(s.batch.connect(s.alice).getFunction("claim")(id)).to.changeEtherBalance(ethers, s.alice, ethers.parseEther("0.05"), { includeFee: false });
  });

  it("pausing Editions stops mint, list and buy; unlist and transfers stay open", async () => {
    const s = await suite();
    const { id, token } = await launched(s);
    await s.launchpad.connect(s.alice).getFunction("buy")(id, 0, { value: ethers.parseEther("0.2") });
    await s.editions.connect(s.creator).getFunction("configure")(id, 100n, 5);
    await token.connect(s.alice).getFunction("approve")(await s.editions.getAddress(), 300n);
    await s.editions.connect(s.alice).getFunction("mint")(id);
    await s.editions.connect(s.alice).getFunction("list")(1n, 10n);
    await s.editions.getFunction("pause")();
    await expect(s.editions.connect(s.alice).getFunction("mint")(id)).to.be.revertedWithCustomError(s.editions, "EnforcedPause");
    await expect(s.editions.connect(s.bob).getFunction("buy")(1n, { value: 10n })).to.be.revertedWithCustomError(s.editions, "EnforcedPause");
    await s.editions.connect(s.alice).getFunction("unlist")(1n);
    await expect(s.editions.connect(s.alice).getFunction("list")(1n, 10n)).to.be.revertedWithCustomError(s.editions, "EnforcedPause");
    await s.editions.connect(s.alice).getFunction("transferFrom")(s.alice.address, s.bob.address, 1n);
    await s.editions.getFunction("unpause")();
    await s.editions.connect(s.alice).getFunction("mint")(id);
  });
});

describe("V3 rollout: upgrade timelock", () => {
  it("moves admin and upgrade rights to the timelock; upgrades then wait out the delay", async () => {
    const s = await suite();
    const all = await Promise.all(PROXY_KEYS.map((k) => (s as unknown as Record<string, { getAddress(): Promise<string> }>)[k]!.getAddress()));
    const tl = await (await ethers.getContractFactory("RuneUpgradeTimelock")).deploy(UPGRADE_DELAY, [s.admin.address], [s.admin.address]);
    const tlAddr = await tl.getAddress();
    await handover(ethers, all, tlAddr);
    await handover(ethers, all, tlAddr); // rerun is a no-op

    const ADMIN = ethers.ZeroHash;
    for (const a of all) {
      const c = await ethers.getContractAt("RuneEditions", a);
      expect(await c.getFunction("hasRole")(ADMIN, s.admin.address)).to.equal(false);
      expect(await c.getFunction("hasRole")(await c.getFunction("UPGRADER_ROLE")(), tlAddr)).to.equal(true);
    }
    // Pause stays on the hot key so an incident needs no delay.
    await s.editions.getFunction("pause")();

    const proxy = await s.launchpad.getAddress();
    const newImpl = (await up.prepareUpgrade(proxy, await ethers.getContractFactory("RuneLaunchpadV2Mock"), { kind: "uups" })) as string;
    await expect(s.launchpad.getFunction("upgradeToAndCall")(newImpl, "0x")).to.be.revertedWithCustomError(s.launchpad, "AccessControlUnauthorizedAccount");

    const data = s.launchpad.interface.encodeFunctionData("upgradeToAndCall", [newImpl, "0x"]);
    const salt = ethers.id("v3-test");
    await tl.getFunction("schedule")(proxy, 0, data, ethers.ZeroHash, salt, UPGRADE_DELAY);
    await expect(tl.getFunction("execute")(proxy, 0, data, ethers.ZeroHash, salt)).to.be.revertedWithCustomError(tl, "TimelockUnexpectedOperationState");
    await expect(tl.connect(s.alice).getFunction("schedule")(proxy, 0, data, ethers.ZeroHash, ethers.id("x"), UPGRADE_DELAY)).to.be.revertedWithCustomError(tl, "AccessControlUnauthorizedAccount");
    await networkHelpers.time.increase(UPGRADE_DELAY);
    await tl.getFunction("execute")(proxy, 0, data, ethers.ZeroHash, salt);
    expect(await up.erc1967.getImplementationAddress(proxy)).to.equal(newImpl);
  });
});
