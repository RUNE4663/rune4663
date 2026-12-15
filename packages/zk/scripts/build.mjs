import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, cpSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import * as snarkjs from "snarkjs";

const B = "build";
const PTAU = `${B}/pot14.ptau`;
const PTAU_URL = "https://pse-trusted-setup-ppot.s3.eu-central-1.amazonaws.com/pot28_0080/ppot_0080_14.ptau";
mkdirSync(B, { recursive: true });

if (!existsSync(PTAU)) {
  const res = await fetch(PTAU_URL);
  if (!res.ok) throw new Error(`ptau download failed: ${res.status}`);
  writeFileSync(PTAU, Buffer.from(await res.arrayBuffer()));
}
console.log("ptau sha256", createHash("sha256").update(readFileSync(PTAU)).digest("hex"));

// circom2 runs in WASI and cannot follow pnpm symlinks, so circomlib is copied in.
cpSync(realpathSync("node_modules/circomlib/circuits"), `${B}/lib/circomlib/circuits`, { recursive: true });
execFileSync("node_modules/.bin/circom2", ["circuits/origin_pass.circom", "-l", `${B}/lib`, "--r1cs", "--wasm", "-o", B], { stdio: "inherit" });
const info = await snarkjs.r1cs.info(`${B}/origin_pass.r1cs`);
console.log("constraints", info.nConstraints);

await snarkjs.zKey.newZKey(`${B}/origin_pass.r1cs`, PTAU, `${B}/op_0.zkey`);
// Single contribution with fresh OS entropy; documented as a testnet-grade phase-2 setup.
await snarkjs.zKey.contribute(`${B}/op_0.zkey`, `${B}/origin_pass.zkey`, "rune4663-testnet", createHash("sha256").update(crypto.getRandomValues(new Uint8Array(64))).digest("hex"));
const vkey = await snarkjs.zKey.exportVerificationKey(`${B}/origin_pass.zkey`);
writeFileSync(`${B}/verification_key.json`, JSON.stringify(vkey, null, 2));

const templates = { groth16: readFileSync("node_modules/snarkjs/templates/verifier_groth16.sol.ejs", "utf8") };
let sol = await snarkjs.zKey.exportSolidityVerifier(`${B}/origin_pass.zkey`, templates);
sol = sol.replace(/pragma solidity [^;]+;/, "pragma solidity 0.8.28;").replace("contract Groth16Verifier", "contract RuneOriginPassVerifier");
writeFileSync("../contracts/contracts/RuneOriginPassVerifier.sol", sol);

mkdirSync("../../apps/web/public/zk", { recursive: true });
copyFileSync(`${B}/origin_pass_js/origin_pass.wasm`, "../../apps/web/public/zk/origin_pass.wasm");
copyFileSync(`${B}/origin_pass.zkey`, "../../apps/web/public/zk/origin_pass.zkey");
copyFileSync(`${B}/verification_key.json`, "../../apps/web/public/zk/verification_key.json");
console.log("done");
process.exit(0);
