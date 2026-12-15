/**
 * Local end-to-end seed: drives every contract flow on a Hardhat node through real transactions,
 * so the indexer and the web app can be checked against chain state. Refuses any chain but 31337.
 */
import hre from "hardhat";
import { readFileSync } from "node:fs";

const { ethers } = await hre.network.create();
const chainId = (await ethers.provider.getNetwork()).chainId;
if (chainId !== 31337n) throw new Error("e2e-seed runs on the local node only");

const d = JSON.parse(readFileSync("deployments/localhost.json", "utf8")).contracts;
const SITE = process.env.SITE ?? "http://localhost:3463";
const [admin, creator, ...traders] = await ethers.getSigners();
const at = (name: string, addr: string) => ethers.getContractAt(name, addr);
const registry = await at("RuneOriginRegistry", d.registry.proxy);
const launchpad = await at("RuneLaunchpad", d.launchpad.proxy);
const batch = await at("RuneBlindBatch", d.batch.proxy);
const editions = await at("RuneEditions", d.editions.proxy);
const vault = await at("RuneMirrorVault", d.vault.proxy);
const warp = async (s: number) => { await ethers.provider.send("evm_increaseTime", [s]); await ethers.provider.send("evm_mine", []); };
const send = async (p: Promise<{ wait(): Promise<unknown> }>) => (await p).wait();

async function metadata(description: string) {
  const fd = new FormData();
  fd.set("description", description);
  fd.set("website", "");
  fd.set("x", "rune4663");
  fd.set("telegram", "");
  const r = await fetch(`${SITE}/api/metadata`, { method: "POST", body: fd });
  if (!r.ok) throw new Error("metadata upload failed: " + (await r.text()));
  return ((await r.json()) as { data: { uri: string } }).data.uri;
}

async function artifact(name: string, symbol: string, div: number, supply: bigint, verify = true) {
  const uri = await metadata(`${name} — local end-to-end fixture.`);
  await send(registry.connect(creator).getFunction("createDraft")(name, symbol, div, supply, uri));
  const id = (await registry.getFunction("artifactCount")()) as bigint;
  await send(registry.connect(creator).getFunction("anchor")(id, ethers.id(`etch-${name}`)));
  if (verify) await send(registry.getFunction("verify")(id, 230_000n + id, Number(id)));
  return id;
}

const charter = (o: Record<string, unknown> = {}) => ({ feeBps: 100, rewardShareBps: 3000, antiSnipeSeconds: 0, antiSnipeMaxEth: 0n, native: false, batchSeconds: 0, batchRequirePass: false, ...o });

// Market A: mirror token with a spread of buys and sells over simulated hours.
const a = await artifact("EMBERFORGE", "ᛖ", 2, 21_000_000n);
await send(launchpad.connect(creator).getFunction("launch")(a, charter({ antiSnipeSeconds: 120, antiSnipeMaxEth: ethers.parseEther("0.5") }), 0, { value: ethers.parseEther("0.05") }));
const mA = await launchpad.getFunction("markets")(a);
const tokenA = await at("RuneMirrorToken", mA.token);
for (let i = 0; i < 36; i++) {
  const t = traders[i % 6]!;
  const bal = (await tokenA.getFunction("balanceOf")(t.address)) as bigint;
  if (i % 4 === 3 && bal > 0n) {
    const amt = bal / 3n;
    await send(tokenA.connect(t).getFunction("approve")(d.launchpad.proxy, amt));
    await send(launchpad.connect(t).getFunction("sell")(a, amt, 0));
  } else {
    await send(launchpad.connect(t).getFunction("buy")(a, 0, { value: ethers.parseEther((0.02 + (i % 5) * 0.035).toFixed(3)) }));
  }
  await warp(600 + (i % 3) * 420);
}

// Market B: Native Mode, balances live in the launchpad ledger.
const b = await artifact("BLACKSANDTIDE", "ᛚ", 0, 1_000_000n);
await send(launchpad.connect(creator).getFunction("launch")(b, charter({ native: true, feeBps: 50 }), 0));
for (let i = 0; i < 10; i++) {
  await send(launchpad.connect(traders[(i + 2) % 6]!).getFunction("buy")(b, 0, { value: ethers.parseEther((0.01 + i * 0.01).toFixed(2)) }));
  await warp(900);
}

// Market C: Blind Batch — sealed commits, reveals, one clearing price, claims.
const c = await artifact("ASHVEILGATE", "ᚨ", 4, 5_000_000n);
await send(launchpad.connect(creator).getFunction("launch")(c, charter({ batchSeconds: 900, antiSnipeMaxEth: ethers.parseEther("0.3") }), 0));
const coder = ethers.AbiCoder.defaultAbiCoder();
const empty = { root: 0n, nullifierHash: 0n, a: [0n, 0n], b: [[0n, 0n], [0n, 0n]], c: [0n, 0n] };
const bids = traders.slice(0, 4).map((t, i) => ({ t, amount: ethers.parseEther((0.05 + i * 0.04).toFixed(2)), salt: ethers.hexlify(ethers.randomBytes(32)) }));
for (const x of bids) {
  const commitment = ethers.keccak256(coder.encode(["uint256", "address", "uint256", "bytes32"], [c, x.t.address, x.amount, x.salt]));
  await send(batch.connect(x.t).getFunction("commit")(c, commitment, empty, { value: x.amount + ethers.parseEther("0.02") }));
}
await warp(610);
for (const x of bids) await send(batch.connect(x.t).getFunction("reveal")(c, x.amount, x.salt));
await warp(300);
await send(batch.getFunction("settle")(c));
for (const x of bids) await send(batch.connect(x.t).getFunction("claim")(c));
for (let i = 0; i < 8; i++) { await send(launchpad.connect(traders[4 + (i % 2)]!).getFunction("buy")(c, 0, { value: ethers.parseEther("0.03") })); await warp(700); }

// D stays Anchored: the tracker view on /launch.
await artifact("QUIETCAIRN", "ᛁ", 0, 100_000n, false);

// Editions on A: post a seed block first, so mints seed the next one.
await send(editions.connect(creator).getFunction("configure")(a, 1_000n * 100n, 64));
const tip = Number(await (await fetch("https://mempool.space/signet/api/blocks/tip/height")).text());
const tipHash = (await (await fetch(`https://mempool.space/signet/api/block-height/${tip}`)).text()).trim();
await send(editions.getFunction("postBtcBlock")(tip, "0x" + tipHash));
for (const t of traders.slice(0, 3)) {
  await send(tokenA.connect(t).getFunction("approve")(d.editions.proxy, 1_000n * 100n));
  await send(editions.connect(t).getFunction("mint")(a));
}

// Vault: one holder returns to a Signet address; the operator attests the reserve.
const holder = traders[1]!;
const amt = ((await tokenA.getFunction("balanceOf")(holder.address)) as bigint) / 10n;
await send(tokenA.connect(holder).getFunction("approve")(d.vault.proxy, amt));
await send(vault.connect(holder).getFunction("requestReturn")(mA.token, amt, "tb1pqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesf3hn0c"));
await send(vault.getFunction("attestReserve")(mA.token, 21_000_000n * 100n, tip));
console.log(`seeded: markets ${a}, ${b}, ${c}; anchored 4; editions minted 3; head block ${await ethers.provider.getBlockNumber()}`);
