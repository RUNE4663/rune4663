import hre from "hardhat";
import { upgrades } from "@openzeppelin/hardhat-upgrades";
import { writeFileSync } from "node:fs";
import { deployAll } from "./lib/deploy.js";

const EXPECTED: Record<string, bigint> = { rhTestnet: 46630n, rhMainnet: 4663n, localhost: 31337n, default: 31337n };
const VIRTUAL_ETH: Record<string, string> = { rhTestnet: "0.5", rhMainnet: "0.5", default: "1" };
const SITE: Record<string, string> = { rhTestnet: "https://testnet.rune4663.com", rhMainnet: "https://rune4663.com", default: "http://localhost:3000" };

const connection = await hre.network.create();
const { ethers, networkName } = connection;
const up = await upgrades(hre, connection);
const [signer] = await ethers.getSigners();
const chainId = (await ethers.provider.getNetwork()).chainId;

// Hard stop if the wallet or chain is not the one this run expects.
if (chainId !== (EXPECTED[networkName] ?? -1n)) throw new Error(`chain id ${chainId} does not match ${networkName}`);
const expectedSigner = process.env.DEPLOYER_ADDRESS;
if (networkName !== "default" && networkName !== "localhost" && signer!.address.toLowerCase() !== expectedSigner?.toLowerCase()) throw new Error("signer is not DEPLOYER_ADDRESS");

const startBalance = await ethers.provider.getBalance(signer!.address);
const startNonce = await ethers.provider.getTransactionCount(signer!.address);
const startBlock = await ethers.provider.getBlockNumber();
const gasPrice = (await ethers.provider.getFeeData()).gasPrice ?? 0n;
const budgetGas = 30_000_000n;
console.log(`network=${networkName} chainId=${chainId} signer=${signer!.address}`);
console.log(`balance=${ethers.formatEther(startBalance)} ETH gasPrice=${ethers.formatUnits(gasPrice, "gwei")} gwei worst-case=${ethers.formatEther(gasPrice * budgetGas)} ETH`);
if (startBalance < gasPrice * budgetGas) throw new Error("balance below worst-case deployment cost");

const out: Record<string, { proxy?: string; implementation?: string; address?: string }> = {};
const c = await deployAll(ethers, up, {
  admin: signer!.address,
  operator: signer!.address,
  virtualEth: ethers.parseEther(VIRTUAL_ETH[networkName] ?? "1"),
  editionsBaseURI: `${SITE[networkName] ?? SITE.default}/api/v1/editions/`,
  log: (name, address) => console.log(`  ${name}: ${address}`),
});

for (const [key, contract] of Object.entries(c)) {
  const address = await contract.getAddress();
  const implementation = await up.erc1967.getImplementationAddress(address).catch(() => undefined);
  out[key] = implementation ? { proxy: address, implementation } : { address };
}

const endBalance = await ethers.provider.getBalance(signer!.address);
const record = {
  network: networkName,
  chainId: Number(chainId),
  deployedAt: new Date().toISOString(),
  startBlock,
  endBlock: await ethers.provider.getBlockNumber(),
  nonceRange: [startNonce, await ethers.provider.getTransactionCount(signer!.address)],
  costWei: (startBalance - endBalance).toString(),
  contracts: out,
};
writeFileSync(`deployments/${networkName}.json`, JSON.stringify(record, null, 2) + "\n");
console.log(`cost=${ethers.formatEther(startBalance - endBalance)} ETH → deployments/${networkName}.json`);
