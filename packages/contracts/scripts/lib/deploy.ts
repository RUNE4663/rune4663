import type { HardhatEthers } from "@nomicfoundation/hardhat-ethers/types";
import type { upgrades } from "@openzeppelin/hardhat-upgrades";

type UpgradesApi = Awaited<ReturnType<typeof upgrades>>;

export interface DeployOptions {
  admin: string;
  operator: string;
  virtualEth: bigint;
  editionsBaseURI: string;
  log?: (step: string, address: string) => void;
}

// Deploys and wires the full RUNE4663 suite; every stateful contract sits behind a UUPS proxy.
export async function deployAll(ethers: HardhatEthers, up: UpgradesApi, o: DeployOptions) {
  const log = o.log ?? (() => {});
  const uups = { kind: "uups" as const };

  const registry = await up.deployProxy(await ethers.getContractFactory("RuneOriginRegistry"), [o.admin, o.operator, o.admin], uups);
  await registry.waitForDeployment();
  log("RuneOriginRegistry", await registry.getAddress());

  const tokenImpl = await (await ethers.getContractFactory("RuneMirrorToken")).deploy();
  await tokenImpl.waitForDeployment();
  log("RuneMirrorToken (implementation)", await tokenImpl.getAddress());

  const launchpad = await up.deployProxy(
    await ethers.getContractFactory("RuneLaunchpad"),
    [o.admin, await registry.getAddress(), await tokenImpl.getAddress(), o.virtualEth],
    uups,
  );
  await launchpad.waitForDeployment();
  log("RuneLaunchpad", await launchpad.getAddress());

  const verifier = await (await ethers.getContractFactory("RuneOriginPassVerifier")).deploy();
  await verifier.waitForDeployment();
  log("RuneOriginPassVerifier", await verifier.getAddress());

  const pass = await up.deployProxy(await ethers.getContractFactory("RuneOriginPass"), [o.admin, o.operator, await verifier.getAddress()], uups);
  await pass.waitForDeployment();
  log("RuneOriginPass", await pass.getAddress());

  const batch = await up.deployProxy(await ethers.getContractFactory("RuneBlindBatch"), [o.admin, await launchpad.getAddress(), await pass.getAddress()], uups);
  await batch.waitForDeployment();
  log("RuneBlindBatch", await batch.getAddress());

  const vault = await up.deployProxy(await ethers.getContractFactory("RuneMirrorVault"), [o.admin, o.operator, await registry.getAddress()], uups);
  await vault.waitForDeployment();
  log("RuneMirrorVault", await vault.getAddress());

  const rewards = await up.deployProxy(await ethers.getContractFactory("RuneRewardRounds"), [o.admin, o.operator], uups);
  await rewards.waitForDeployment();
  log("RuneRewardRounds", await rewards.getAddress());

  const pqVault = await up.deployProxy(await ethers.getContractFactory("RunePQVault"), [o.admin, o.operator], uups);
  await pqVault.waitForDeployment();
  log("RunePQVault", await pqVault.getAddress());

  const editions = await up.deployProxy(
    await ethers.getContractFactory("RuneEditions"),
    [o.admin, o.operator, await registry.getAddress(), o.editionsBaseURI],
    uups,
  );
  await editions.waitForDeployment();
  log("RuneEditions", await editions.getAddress());

  const LIFECYCLE = await registry.getFunction("LIFECYCLE_ROLE")();
  await (await registry.getFunction("grantRole")(LIFECYCLE, await launchpad.getAddress())).wait();
  await (await registry.getFunction("grantRole")(LIFECYCLE, await vault.getAddress())).wait();
  await (await pass.getFunction("grantRole")(await pass.getFunction("CONSUMER_ROLE")(), await batch.getAddress())).wait();
  await (await launchpad.getFunction("setBlindBatch")(await batch.getAddress())).wait();
  await (await launchpad.getFunction("setRewardSink")(await rewards.getAddress())).wait();

  return { registry, tokenImpl, launchpad, verifier, pass, batch, vault, rewards, pqVault, editions };
}
