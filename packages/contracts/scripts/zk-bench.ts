// Measures the Origin Pass Groth16 circuit and writes the numbers the /pass page shows.
// Run: npx hardhat run scripts/zk-bench.ts   (in-process network, nothing is sent anywhere)
import { statSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import hre from "hardhat";
import * as snarkjs from "snarkjs";
import { buildTree, commitmentOf, nullifierHashOf, randomField } from "@rune4663/zk/tree";

const BUILD = "../zk/build/";
const WASM = BUILD + "origin_pass_js/origin_pass.wasm";
const ZKEY = BUILD + "origin_pass.zkey";
const RUNS = 5;

const { ethers } = await hre.network.create();
const [, alice] = await ethers.getSigners();
const verifier = await (await ethers.getContractFactory("RuneOriginPassVerifier")).deploy();

const ids = Array.from({ length: 64 }, () => ({ nullifier: randomField(), trapdoor: randomField() }));
const tree = buildTree(ids.map((i) => commitmentOf(i.nullifier, i.trapdoor)));
const { pathElements, pathIndices } = tree.proof(7);
const scope = 4663n;
const signal = BigInt(alice!.address);
const input = { root: tree.root, nullifierHash: nullifierHashOf(ids[7]!.nullifier, scope), scope, signal_: signal, nullifier: ids[7]!.nullifier, trapdoor: ids[7]!.trapdoor, pathElements, pathIndices };

const times: number[] = [];
let last: Awaited<ReturnType<typeof snarkjs.groth16.fullProve>> | undefined;
for (let i = 0; i < RUNS; i++) {
  const t = performance.now();
  last = await snarkjs.groth16.fullProve(input, WASM, ZKEY);
  times.push(performance.now() - t);
}
const vk = JSON.parse(readFileSync(BUILD + "verification_key.json", "utf8"));
const tv = performance.now();
const okOff = await snarkjs.groth16.verify(vk, last!.publicSignals, last!.proof);
const verifyMs = performance.now() - tv;

const calldata = JSON.parse("[" + (await snarkjs.groth16.exportSolidityCallData(last!.proof, last!.publicSignals)) + "]");
type P2 = [string, string];
const args = calldata as [P2, [P2, P2], P2, [string, string, string, string]];
const ok = await verifier.getFunction("verifyProof")(...args);
const gas = await verifier.getFunction("verifyProof").estimateGas(...args);
const pub: typeof args[3] = [...args[3]];
pub[1] = "0x" + (BigInt(pub[1]!) ^ 1n).toString(16); // flip one bit of the nullifier hash
const okTampered = await verifier.getFunction("verifyProof")(args[0], args[1], args[2], pub);
const info = await snarkjs.r1cs.info(BUILD + "origin_pass.r1cs");
const sorted = [...times].sort((a, b) => a - b);

const out = {
  measuredAt: new Date().toISOString().slice(0, 10),
  machine: `${cpus()[0]!.model.trim()}, Node ${process.versions.node}, snarkjs 0.7.5`,
  scheme: "Groth16 · BN254",
  constraints: Number(info.nConstraints),
  treeDepth: pathElements.length,
  publicInputs: 4,
  proveMsMedian: Math.round(sorted[Math.floor(RUNS / 2)]!),
  proveMsMin: Math.round(sorted[0]!),
  verifyMsOffchain: Math.round(verifyMs),
  proofBytes: 8 * 32,
  verifyGas: Number(gas), // whole eth_call: 21k base + calldata + pairing
  zkeyBytes: statSync(ZKEY).size,
  wasmBytes: statSync(WASM).size,
  checks: { validProofOnchain: ok, validProofOffchain: okOff, tamperedSignalRejected: !okTampered },
};
// @ts-expect-error snarkjs keeps worker threads alive; stop them so the script exits.
await globalThis.curve_bn128?.terminate();
if (!ok || !okOff || okTampered) throw new Error("bench self-check failed: " + JSON.stringify(out.checks));
writeFileSync(new URL("../../../apps/web/src/config/zk-bench.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(out);
