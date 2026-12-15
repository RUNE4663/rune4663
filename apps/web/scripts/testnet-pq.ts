/**
 * PQ Vault on testnet from the creator wallet: register an ML-DSA-65 key (recovery sealed with ML-KEM-768),
 * deposit ETH, then withdraw part of it with an ML-DSA signature checked by the site's named verifier.
 *   STEP=register | STEP=deposit ETH=0.001 | STEP=withdraw ETH=0.0004
 * The ML-DSA seed is kept in ~/.rune4663-secrets/pq-testnet.json and never printed.
 */
import { runePQVaultAbi } from "@rune4663/contracts/abi";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createPublicClient, createWalletClient, defineChain, hashTypedData, http, parseEther, zeroAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { PQ_DOMAIN, WITHDRAW_TYPES } from "../src/lib/pq";
import { fromSeed, keyHash, newPq, pqSign, sealRecovery, type PqKeys } from "../src/lib/pq-client";

const SITE = "https://testnet.rune4663.com";
const DIR = join(homedir(), ".rune4663-secrets");
const KEY_FILE = join(DIR, "pq-testnet.json");
const chain = defineChain({ id: 46630, name: "Robinhood Chain Testnet", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["https://rpc.testnet.chain.robinhood.com"] } } });
const wallet2 = readFileSync(join(DIR, "wallets.env"), "utf8").match(/^WALLET2_PRIVATE_KEY=(\S+)$/m)?.[1] as Hex;
const account = privateKeyToAccount(wallet2);
const pub = createPublicClient({ chain, transport: http() });
const wal = createWalletClient({ chain, transport: http(), account });
if ((await pub.getChainId()) !== 46630) throw new Error("wrong chain");
const deployment = JSON.parse(readFileSync(new URL("../../../packages/contracts/deployments/rhTestnet.json", import.meta.url), "utf8"));
const vault = { address: deployment.contracts.pqVault.proxy as `0x${string}`, abi: runePQVaultAbi };

function keys(): PqKeys {
  if (!existsSync(KEY_FILE)) writeFileSync(KEY_FILE, JSON.stringify({ seed: newPq().seed }), { mode: 0o600 });
  const { seed } = JSON.parse(readFileSync(KEY_FILE, "utf8")) as { seed: Hex };
  return fromSeed(Buffer.from(seed.slice(2), "hex"));
}

async function write(label: string, functionName: string, args: unknown[], value?: bigint) {
  const { request } = await pub.simulateContract({ ...vault, functionName, args, value, account } as never);
  const hash = await wal.writeContract(request as never);
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`${label} ${hash} status=${r.status} gas=${r.gasUsed}`);
}

const k = keys();
const step = process.env.STEP;
if (step === "register") {
  const { payload } = await sealRecovery(k);
  await write("registerKey", "registerKey", [keyHash(k), payload]);
} else if (step === "deposit") {
  const amount = parseEther(process.env.ETH!);
  await write("deposit", "deposit", [zeroAddress, amount], amount);
} else if (step === "withdraw") {
  const amount = parseEther(process.env.ETH!);
  const id = (await pub.readContract({ ...vault, functionName: "accountOf", args: [account.address] })) as bigint;
  const acct = (await pub.readContract({ ...vault, functionName: "accounts", args: [id] })) as readonly [Hex, Hex, Hex, bigint, Hex, bigint];
  if (acct[1] !== keyHash(k)) throw new Error("local ML-DSA key does not match the registered key hash");
  const deadline = Math.floor(Date.now() / 1000) + 900;
  const digest = hashTypedData({ domain: PQ_DOMAIN(46630, vault.address), types: WITHDRAW_TYPES, primaryType: "Withdraw", message: { owner: account.address, token: zeroAddress, amount, to: account.address, nonce: acct[3], deadline: BigInt(deadline), pqKeyHash: acct[1] } });
  const res = await fetch(`${SITE}/api/pq/attest`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "withdraw", owner: account.address, token: zeroAddress, amount: amount.toString(), to: account.address, deadline, publicKey: k.publicKey, signature: pqSign(k, digest) }) });
  if (!res.ok) throw new Error(`attest ${res.status} ${await res.text()}`);
  const { attestation } = ((await res.json()) as { data: { attestation: Hex } }).data;
  await write("withdraw", "withdraw", [zeroAddress, amount, account.address, BigInt(deadline), attestation]);
} else {
  console.log("STEP=register | deposit | withdraw");
}
process.exit(0);
