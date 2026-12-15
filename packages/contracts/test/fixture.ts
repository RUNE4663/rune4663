import hre from "hardhat";
import { upgrades } from "@openzeppelin/hardhat-upgrades";
import { deployAll } from "../scripts/lib/deploy.js";

export const connection = await hre.network.create();
export const { ethers, networkHelpers } = connection;
export const up = await upgrades(hre, connection);

export const NAME = "FIRSTLIGHT";

export async function suite() {
  const [admin, creator, alice, bob, carol] = await ethers.getSigners();
  const c = await deployAll(ethers, up, {
    admin: admin.address,
    operator: admin.address,
    virtualEth: ethers.parseEther("1"),
    editionsBaseURI: "https://testnet.rune4663.com/api/editions/",
  });
  return { ...c, admin, creator, alice, bob, carol };
}

type Suite = Awaited<ReturnType<typeof suite>>;

export const charter = (over: Partial<Record<string, unknown>> = {}) => ({
  feeBps: 100,
  rewardShareBps: 2000,
  antiSnipeSeconds: 0,
  antiSnipeMaxEth: 0n,
  native: false,
  batchSeconds: 0,
  batchRequirePass: false,
  ...over,
});

// Draft → Anchored → Verified for a creator-owned artifact.
export async function verifiedArtifact(s: Suite, name = NAME, supply = 1_000_000n, divisibility = 2) {
  await (await s.registry.connect(s.creator).getFunction("createDraft")(name, "ᚱ" + name.slice(0, 3), divisibility, supply, "ipfs://meta")).wait();
  const id = await s.registry.getFunction("artifactCount")();
  await (await s.registry.connect(s.creator).getFunction("anchor")(id, ethers.id("etch-" + name))).wait();
  await (await s.registry.getFunction("verify")(id, 230_001n, 7)).wait();
  return id as bigint;
}

export async function launched(s: Suite, over: Partial<Record<string, unknown>> = {}, value = 0n) {
  const id = await verifiedArtifact(s);
  await (await s.launchpad.connect(s.creator).getFunction("launch")(id, charter(over), 0, { value })).wait();
  const m = await s.launchpad.getFunction("markets")(id);
  const token = await ethers.getContractAt("RuneMirrorToken", m.token);
  return { id, token, market: m };
}
