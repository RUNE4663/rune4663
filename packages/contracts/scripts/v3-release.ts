// V3 Afterimage Vault rollout on a live network: pause switches for Blind Batch and Editions,
// then RuneUpgradeTimelock takes admin + upgrade rights on every proxy. Idempotent: rerun after any failure.
// Run: npx hardhat run scripts/v3-release.ts --network rhTestnet|rhMainnet
import hre from "hardhat";
import { upgrades } from "@openzeppelin/hardhat-upgrades";
import { readFileSync, writeFileSync } from "node:fs";
import { handover, PROXY_KEYS, UPGRADE_DELAY } from "./lib/rollout.js";

const EXPECTED: Record<string, bigint> = { rhTestnet: 46630n, rhMainnet: 4663n, localhost: 31337n };

const connection = await hre.network.create();
const { ethers, networkName } = connection;
const up = await upgrades(hre, connection);
const [signer] = await ethers.getSigners();
const chainId = (await ethers.provider.getNetwork()).chainId;
if (chainId !== (EXPECTED[networkName] ?? -1n)) throw new Error(`chain id ${chainId} does not match ${networkName}`);
if (networkName !== "localhost" && signer!.address.toLowerCase() !== process.env.DEPLOYER_ADDRESS?.toLowerCase()) throw new Error("signer is not DEPLOYER_ADDRESS");

const file = `deployments/${networkName}.json`;
const dep = JSON.parse(readFileSync(file, "utf8"));
const C = dep.contracts as Record<string, { proxy?: string; implementation?: string; address?: string; minDelay?: number }>;
const save = () => writeFileSync(file, JSON.stringify(dep, null, 2) + "\n");

const startBalance = await ethers.provider.getBalance(signer!.address);
const startBlock = await ethers.provider.getBlockNumber();
console.log(`network=${networkName} balance=${ethers.formatEther(startBalance)} ETH`);

// 1 · Pause switches. upgradeProxy checks storage layout against the manifest before it sends anything.
for (const [key, name] of [["batch", "RuneBlindBatch"], ["editions", "RuneEditions"]] as const) {
  const proxy = C[key]!.proxy!;
  const has = await (await ethers.getContractAt(name, proxy)).getFunction("PAUSER_ROLE")().then(() => true, () => false);
  if (!has) {
    await up.upgradeProxy(proxy, await ethers.getContractFactory(name), { kind: "uups", redeployImplementation: "onchange" });
    console.log(`  ${name} upgraded`);
  }
  C[key]!.implementation = await up.erc1967.getImplementationAddress(proxy);
  save();
  const c = await ethers.getContractAt(name, proxy);
  const PAUSER = await c.getFunction("PAUSER_ROLE")();
  if (!(await c.getFunction("hasRole")(PAUSER, signer!.address))) await (await c.getFunction("grantRole")(PAUSER, signer!.address)).wait();
  console.log(`  ${name} impl ${C[key]!.implementation} · pauser set`);
}

// 2 · Timelock: the deployer proposes and executes, nobody administers it, every call waits UPGRADE_DELAY.
if (!C.timelock) {
  const tl = await (await ethers.getContractFactory("RuneUpgradeTimelock")).deploy(UPGRADE_DELAY, [signer!.address], [signer!.address]);
  await tl.waitForDeployment();
  C.timelock = { address: await tl.getAddress(), minDelay: UPGRADE_DELAY };
  save();
}
const TL = C.timelock.address!;
console.log(`  RuneUpgradeTimelock ${TL} · delay ${C.timelock.minDelay} s`);

// 3 · Handover: admin + upgrader to the timelock, the hot key keeps pause and operator roles.
await handover(ethers, PROXY_KEYS.map((k) => C[k]!.proxy!), TL, (a) => console.log(`  handed over ${a}`));

// 4 · Self-check from chain state, not from what the script believes it did.
const ADMIN = ethers.ZeroHash;
for (const k of PROXY_KEYS) {
  const c = await ethers.getContractAt("RuneEditions", C[k]!.proxy!);
  const UP = await c.getFunction("UPGRADER_ROLE")();
  const ok = (await c.getFunction("hasRole")(ADMIN, TL)) && (await c.getFunction("hasRole")(UP, TL))
    && !(await c.getFunction("hasRole")(ADMIN, signer!.address)) && !(await c.getFunction("hasRole")(UP, signer!.address));
  if (!ok) throw new Error(`role check failed on ${k}`);
}
const delay = await (await ethers.getContractAt("RuneUpgradeTimelock", TL)).getFunction("getMinDelay")();
if (delay !== BigInt(UPGRADE_DELAY)) throw new Error("timelock delay mismatch");

const spent = startBalance - (await ethers.provider.getBalance(signer!.address));
dep.v3 = { releasedAt: new Date().toISOString(), blocks: [dep.v3?.blocks?.[0] ?? startBlock, await ethers.provider.getBlockNumber()], costWei: (BigInt(dep.v3?.costWei ?? 0) + spent).toString() };
save();
console.log(`done · spent ${ethers.formatEther(spent)} ETH · all ${PROXY_KEYS.length} proxies answer to the timelock`);
