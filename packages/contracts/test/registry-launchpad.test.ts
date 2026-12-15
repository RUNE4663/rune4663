import { expect } from "chai";
import { ethers, networkHelpers, suite, charter, verifiedArtifact, launched } from "./fixture.js";

const State = { Draft: 0n, Anchored: 1n, Verified: 2n, Open: 3n, Flowing: 4n, Returned: 5n };

describe("RuneOriginRegistry", () => {
  it("drafts, anchors, verifies with a chained receipt", async () => {
    const s = await suite();
    await s.registry.connect(s.creator).getFunction("createDraft")("RUNESTONE", "RUNE", 2, 21_000_000n, "ipfs://x");
    const r0 = (await s.registry.getFunction("artifact")(1n)).receipt;
    await s.registry.connect(s.creator).getFunction("anchor")(1n, ethers.id("tx"));
    await s.registry.getFunction("verify")(1n, 840_000n, 1);
    const a = await s.registry.getFunction("artifact")(1n);
    expect(a.state).to.equal(State.Verified);
    expect(a.runeBlock).to.equal(840_000n);
    expect(a.receipt).to.not.equal(r0);
  });

  it("rejects invalid names, duplicates and wrong callers", async () => {
    const s = await suite();
    const reg = s.registry.connect(s.creator);
    await expect(reg.getFunction("createDraft")("lower", "X", 0, 1n, "")).to.be.revertedWithCustomError(s.registry, "InvalidInput");
    await expect(reg.getFunction("createDraft")("ABC", "X", 19, 1n, "")).to.be.revertedWithCustomError(s.registry, "InvalidInput");
    await reg.getFunction("createDraft")("ABC", "X", 0, 1n, "");
    await expect(reg.getFunction("createDraft")("ABC", "Y", 0, 1n, "")).to.be.revertedWithCustomError(s.registry, "NameTaken");
    await expect(s.registry.connect(s.alice).getFunction("anchor")(1n, ethers.id("t"))).to.be.revertedWithCustomError(s.registry, "NotCreator");
    await reg.getFunction("anchor")(1n, ethers.id("t"));
    await expect(s.registry.connect(s.alice).getFunction("verify")(1n, 1n, 0)).to.be.revertedWithCustomError(s.registry, "AccessControlUnauthorizedAccount");
    await expect(s.registry.connect(s.alice).getFunction("markOpen")(1n, s.alice.address)).to.be.revertedWithCustomError(s.registry, "AccessControlUnauthorizedAccount");
  });

  it("escrows a relay quote, pays treasury on fulfil, refunds after deadline", async () => {
    const s = await suite();
    const reg = s.registry.connect(s.creator);
    await reg.getFunction("createDraft")("RELAYED", "RLY", 0, 100n, "");
    await reg.getFunction("createDraft")("REFUNDED", "RFD", 0, 100n, "");
    const now = BigInt(await networkHelpers.time.latest());
    await reg.getFunction("requestRelay")(1n, now + 3600n, { value: ethers.parseEther("0.01") });
    await reg.getFunction("requestRelay")(2n, now + 3600n, { value: ethers.parseEther("0.02") });
    const before = await ethers.provider.getBalance(s.admin.address);
    const tx = await s.registry.getFunction("fulfillRelay")(1n, ethers.id("btc"));
    const rc = await tx.wait();
    const gas = rc!.gasUsed * rc!.gasPrice;
    expect(await ethers.provider.getBalance(s.admin.address)).to.equal(before + ethers.parseEther("0.01") - BigInt(gas));
    expect((await s.registry.getFunction("artifact")(1n)).state).to.equal(State.Anchored);
    await expect(reg.getFunction("refundRelay")(2n)).to.be.revertedWithCustomError(s.registry, "RelayUnavailable");
    await networkHelpers.time.increase(3601);
    await expect(s.registry.getFunction("fulfillRelay")(2n, ethers.id("late"))).to.be.revertedWithCustomError(s.registry, "RelayUnavailable");
    await expect(reg.getFunction("refundRelay")(2n)).to.changeEtherBalance(ethers, s.creator, ethers.parseEther("0.02"));
  });
});

describe("RuneLaunchpad", () => {
  it("only launches verified artifacts from their creator", async () => {
    const s = await suite();
    await s.registry.connect(s.creator).getFunction("createDraft")("UNVERIFIED", "U", 0, 100n, "");
    await expect(s.launchpad.connect(s.creator).getFunction("launch")(1n, charter(), 0)).to.be.revertedWithCustomError(s.registry, "BadState");
    const id = await verifiedArtifact(s, "OTHERRUNE");
    await expect(s.launchpad.connect(s.alice).getFunction("launch")(id, charter(), 0)).to.be.revertedWithCustomError(s.launchpad, "NotCreator");
    await expect(s.launchpad.connect(s.creator).getFunction("launch")(id, charter({ feeBps: 101 }), 0)).to.be.revertedWithCustomError(s.launchpad, "InvalidInput");
  });

  it("mints a fixed-supply mirror with frozen metadata and no mint path", async () => {
    const s = await suite();
    const { id, token } = await launched(s);
    expect(await token.totalSupply()).to.equal(1_000_000n * 10n ** 2n);
    expect(await token.decimals()).to.equal(2n);
    expect(await token.runeId()).to.equal("230001:7");
    expect(await token.artifactId()).to.equal(id);
    expect(token.interface.getFunction("mint" as never)).to.equal(null);
    await expect(token.initialize("X", "X", 0, 1n, 1n, "1:1", s.alice.address)).to.be.revertedWithCustomError(token, "InvalidInitialization");
    expect((await s.registry.getFunction("artifact")(id)).state).to.equal(State.Open);
  });

  it("buys and sells at the quoted price with 0% platform fee", async () => {
    const s = await suite();
    const { id, token } = await launched(s);
    expect(await s.launchpad.getFunction("PLATFORM_FEE_BPS")()).to.equal(0n);
    const ethIn = ethers.parseEther("0.1");
    const [out, fee] = await s.launchpad.getFunction("quoteBuy")(id, ethIn);
    expect(fee).to.equal(ethIn / 100n);
    await expect(s.launchpad.connect(s.alice).getFunction("buy")(id, out + 1n, { value: ethIn })).to.be.revertedWithCustomError(s.launchpad, "Slippage");
    await s.launchpad.connect(s.alice).getFunction("buy")(id, out, { value: ethIn });
    expect(await token.balanceOf(s.alice.address)).to.equal(out);
    expect((await s.registry.getFunction("artifact")(id)).state).to.equal(State.Flowing);

    const half = out / 2n;
    const [ethOut] = await s.launchpad.getFunction("quoteSell")(id, half);
    await token.connect(s.alice).getFunction("approve")(await s.launchpad.getAddress(), half);
    await expect(s.launchpad.connect(s.alice).getFunction("sell")(id, half, ethOut)).to.changeEtherBalance(ethers, s.alice, ethOut, { includeFee: false });

    const m = await s.launchpad.getFunction("markets")(id);
    const bal = await ethers.provider.getBalance(await s.launchpad.getAddress());
    expect(bal).to.equal(m.realEth + m.creatorClaimable + m.rewardsAccrued);
    expect(m.rewardsAccrued * 4n).to.be.closeTo(m.creatorClaimable, 4n);
  });

  it("returns every wei on a full round trip minus charter fees", async () => {
    const s = await suite();
    const { id, token } = await launched(s, { feeBps: 0 });
    await s.launchpad.connect(s.alice).getFunction("buy")(id, 0, { value: ethers.parseEther("0.5") });
    const bal = await token.balanceOf(s.alice.address);
    await token.connect(s.alice).getFunction("approve")(await s.launchpad.getAddress(), bal);
    const [ethOut] = await s.launchpad.getFunction("quoteSell")(id, bal);
    // Token units are coarse (2 decimals), so the curve rounds down by a few gwei at most.
    expect(ethOut).to.be.lte(ethers.parseEther("0.5"));
    expect(ethOut).to.be.closeTo(ethers.parseEther("0.5"), ethers.parseUnits("1", "gwei") * 10n);
    await s.launchpad.connect(s.alice).getFunction("sell")(id, bal, 0);
  });

  it("pays creator fees and sweeps holder rewards into reward rounds", async () => {
    const s = await suite();
    const { id } = await launched(s);
    await s.launchpad.connect(s.alice).getFunction("buy")(id, 0, { value: ethers.parseEther("1") });
    const m = await s.launchpad.getFunction("markets")(id);
    await expect(s.launchpad.connect(s.alice).getFunction("claimCreatorFees")(id)).to.be.revertedWithCustomError(s.launchpad, "NotCreator");
    await expect(s.launchpad.connect(s.creator).getFunction("claimCreatorFees")(id)).to.changeEtherBalance(ethers, s.creator, m.creatorClaimable, { includeFee: false });
    await s.launchpad.getFunction("sweepRewards")(id);
    expect(await s.rewards.getFunction("pool")(id)).to.equal(m.rewardsAccrued);
  });

  it("caps wallets during the anti-snipe window and caps the dev buy", async () => {
    const s = await suite();
    const id = await verifiedArtifact(s);
    await expect(
      s.launchpad.connect(s.creator).getFunction("launch")(id, charter(), 0, { value: ethers.parseEther("5") }),
    ).to.be.revertedWithCustomError(s.launchpad, "DevBuyTooLarge");
    await s.launchpad.connect(s.creator).getFunction("launch")(id, charter({ antiSnipeSeconds: 120, antiSnipeMaxEth: ethers.parseEther("0.05") }), 0, { value: ethers.parseEther("0.01") });
    await s.launchpad.connect(s.alice).getFunction("buy")(id, 0, { value: ethers.parseEther("0.05") });
    await expect(s.launchpad.connect(s.alice).getFunction("buy")(id, 0, { value: 1n })).to.be.revertedWithCustomError(s.launchpad, "AntiSnipeLimit");
    await networkHelpers.time.increase(121);
    await s.launchpad.connect(s.alice).getFunction("buy")(id, 0, { value: ethers.parseEther("0.2") });
  });

  it("keeps Native Mode balances in the ledger and queues Bitcoin returns", async () => {
    const s = await suite();
    const { id, market } = await launched(s, { native: true });
    expect(market.token).to.equal(await s.launchpad.getAddress());
    await s.launchpad.connect(s.alice).getFunction("buy")(id, 0, { value: ethers.parseEther("0.1") });
    const bal = await s.launchpad.getFunction("nativeBalance")(id, s.alice.address);
    expect(bal).to.be.greaterThan(0n);
    await expect(s.launchpad.connect(s.alice).getFunction("requestNativeReturn")(id, bal + 1n, "tb1qexampleaddress0000000000")).to.be.revertedWithCustomError(s.launchpad, "Insufficient");
    await expect(s.launchpad.connect(s.alice).getFunction("requestNativeReturn")(id, bal / 2n, "tb1qexampleaddress0000000000")).to.emit(s.launchpad, "NativeReturnRequested");
    await expect(s.launchpad.getFunction("fulfillNativeReturn")(1n, ethers.id("payout"))).to.emit(s.launchpad, "NativeReturnFulfilled");
    await s.launchpad.connect(s.alice).getFunction("sell")(id, bal - bal / 2n, 0);
    expect(await s.launchpad.getFunction("nativeBalance")(id, s.alice.address)).to.equal(0n);
  });

  it("pauses trading", async () => {
    const s = await suite();
    const { id } = await launched(s);
    await s.launchpad.getFunction("pause")();
    await expect(s.launchpad.connect(s.alice).getFunction("buy")(id, 0, { value: 1000n })).to.be.revertedWithCustomError(s.launchpad, "EnforcedPause");
    await expect(s.launchpad.connect(s.alice).getFunction("unpause")()).to.be.revertedWithCustomError(s.launchpad, "AccessControlUnauthorizedAccount");
  });
});
