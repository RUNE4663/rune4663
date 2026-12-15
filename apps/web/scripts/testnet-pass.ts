/**
 * Origin Pass from the command line, against the public testnet site:
 *   STEP=issue   sign the pass message with the Signet etch wallet (BIP-322) and register the commitment
 *   STEP=claim   prove membership in the latest root (Groth16) and claim on-chain from the creator wallet
 * Secrets: ~/.rune4663-secrets/signet.env (SIGNET_WIF), wallets.env (WALLET2_PRIVATE_KEY), pass-testnet.json (identity).
 */
import { buildTree, commitmentOf, nullifierHashOf, randomField } from "@rune4663/zk/tree";
import { runeOriginPassAbi } from "@rune4663/contracts/abi";
import { Signer } from "bip322-js";
import * as snarkjs from "snarkjs";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { passMessage } from "../src/lib/pass-message";

const SITE = "https://testnet.rune4663.com";
const DIR = join(homedir(), ".rune4663-secrets");
const ID_FILE = join(DIR, "pass-testnet.json");
const chain = defineChain({ id: 46630, name: "Robinhood Chain Testnet", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["https://rpc.testnet.chain.robinhood.com"] } } });
const secret = (file: string, key: string) => readFileSync(join(DIR, file), "utf8").match(new RegExp(`^${key}=(\\S+)$`, "m"))?.[1] ?? (() => { throw new Error(`${key} missing`); })();

type Identity = { nullifier: string; trapdoor: string };
function identity(): Identity {
  if (!existsSync(ID_FILE)) writeFileSync(ID_FILE, JSON.stringify({ nullifier: randomField().toString(), trapdoor: randomField().toString() }), { mode: 0o600 });
  return JSON.parse(readFileSync(ID_FILE, "utf8"));
}

const step = process.env.STEP;
const id = identity();
const commitment = commitmentOf(BigInt(id.nullifier), BigInt(id.trapdoor)).toString();

if (step === "issue") {
  const address = process.env.BTC_ADDRESS!;
  const signature = Signer.sign(secret("signet.env", "SIGNET_WIF"), address, passMessage("signet", commitment));
  const res = await fetch(`${SITE}/api/pass/issue`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ btcAddress: address, signature, commitment }) });
  console.log(`issue → ${res.status} ${(await res.text()).slice(0, 200)}`);
} else if (step === "claim") {
  const deployment = JSON.parse(readFileSync(new URL("../../../packages/contracts/deployments/rhTestnet.json", import.meta.url), "utf8"));
  const pass = { address: deployment.contracts.pass.proxy as `0x${string}`, abi: runeOriginPassAbi };
  const account = privateKeyToAccount(secret("wallets.env", "WALLET2_PRIVATE_KEY") as `0x${string}`);
  const pub = createPublicClient({ chain, transport: http() });
  if ((await pub.getChainId()) !== 46630) throw new Error("wrong chain");
  const { data } = (await (await fetch(`${SITE}/api/pass/tree`)).json()) as { data: { leaves: string[]; roots: { root: string; issuedCount: number }[] } };
  const latest = data.roots[0];
  if (!latest) throw new Error("no root published yet");
  const leaves = data.leaves.slice(0, latest.issuedCount).map(BigInt);
  const index = leaves.findIndex((l) => l.toString() === commitment);
  if (index < 0) throw new Error("commitment not in the latest root yet");
  const tree = buildTree(leaves);
  if (tree.root.toString() !== latest.root) throw new Error("tree does not match the published root");
  const scope = (await pub.readContract({ ...pass, functionName: "scopeOf", args: [pass.address, 0n] })) as bigint;
  const signal = (await pub.readContract({ ...pass, functionName: "signalOf", args: [account.address] })) as bigint;
  const { pathElements, pathIndices } = tree.proof(index);
  const nullifierHash = nullifierHashOf(BigInt(id.nullifier), scope);
  const { proof } = await snarkjs.groth16.fullProve(
    { root: tree.root, nullifierHash, scope, signal_: signal, nullifier: BigInt(id.nullifier), trapdoor: BigInt(id.trapdoor), pathElements, pathIndices } as never,
    "public/zk/origin_pass.wasm",
    "public/zk/origin_pass.zkey",
  );
  const p = proof as unknown as { pi_a: string[]; pi_b: string[][]; pi_c: string[] };
  const arg = {
    root: tree.root,
    nullifierHash,
    a: [BigInt(p.pi_a[0]!), BigInt(p.pi_a[1]!)],
    b: [[BigInt(p.pi_b[0]![1]!), BigInt(p.pi_b[0]![0]!)], [BigInt(p.pi_b[1]![1]!), BigInt(p.pi_b[1]![0]!)]],
    c: [BigInt(p.pi_c[0]!), BigInt(p.pi_c[1]!)],
  };
  const wallet = createWalletClient({ chain, transport: http(), account });
  const { request } = await pub.simulateContract({ ...pass, functionName: "claim", args: [arg as never], account });
  const hash = await wallet.writeContract(request);
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`claim ${hash} status=${r.status} gas=${r.gasUsed}`);
} else {
  console.log("STEP=issue BTC_ADDRESS=tb1p… | STEP=claim");
}
process.exit(0);
