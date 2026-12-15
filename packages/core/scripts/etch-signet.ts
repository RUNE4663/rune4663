// Etches a Rune on Bitcoin Signet with a commit–reveal pair, for testnet launches.
// Signet only. The key lives in ~/.rune4663-secrets/signet.env (SIGNET_WIF) and is never printed.
//
//   pnpm tsx scripts/etch-signet.ts address
//   pnpm tsx scripts/etch-signet.ts commit EMBER•FORGE ᛖ 2 2100000000
//   pnpm tsx scripts/etch-signet.ts reveal EMBER•FORGE
import { encodeRunestone, isRunestone, tryDecodeRunestone } from "@magiceden-oss/runestone-lib";
import * as ecc from "@bitcoinerlab/secp256k1";
import * as bitcoin from "bitcoinjs-lib";
import { ECPairFactory, type ECPairInterface } from "ecpair";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

bitcoin.initEccLib(ecc);
const ECPair = ECPairFactory(ecc);
const network = bitcoin.networks.testnet; // Signet shares testnet address encoding (tb1…)
const API = process.env.SIGNET_API_URL ?? "https://mempool.space/signet/api"; // any Esplora-compatible Signet API
const DIR = join(homedir(), ".rune4663-secrets");
const KEY_FILE = join(DIR, "signet.env");
const STATE_DIR = join(DIR, "etch");
const FEE_RATE = 2n; // sat/vB; Signet blocks are rarely full
const POSTAGE = 546n;
const COMMIT_CONFIRMATIONS = 6; // ord: the commitment must be at least 6 blocks deep when the reveal is mined

function key(): ECPairInterface {
  if (!existsSync(KEY_FILE)) {
    mkdirSync(DIR, { recursive: true, mode: 0o700 });
    writeFileSync(KEY_FILE, `SIGNET_WIF=${ECPair.makeRandom({ network }).toWIF()}\n`, { mode: 0o600 });
  }
  const wif = readFileSync(KEY_FILE, "utf8").match(/^SIGNET_WIF=(\S+)$/m)?.[1];
  if (!wif) throw new Error(`SIGNET_WIF missing in ${KEY_FILE}`);
  return ECPair.fromWIF(wif, network);
}

const xOnly = (pub: Uint8Array) => Buffer.from(pub.subarray(1, 33));
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

function wallet(kp: ECPairInterface) {
  const internal = xOnly(kp.publicKey);
  const p2tr = bitcoin.payments.p2tr({ internalPubkey: internal, network });
  const tweaked = kp.tweak(bitcoin.crypto.taggedHash("TapTweak", internal));
  return { internal, address: p2tr.address!, output: p2tr.output!, tweaked };
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, init);
  const body = await res.text();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${body.slice(0, 200)}`);
  return (body.startsWith("{") || body.startsWith("[") ? JSON.parse(body) : body) as T;
}

type Utxo = { txid: string; vout: number; value: number; status: { confirmed: boolean } };

function etchingScript(internal: Buffer, commitment: Buffer) {
  // Key spend is impossible to confuse with this leaf: it needs our signature and carries the name commitment.
  return bitcoin.script.compile([internal, bitcoin.opcodes.OP_CHECKSIG!, bitcoin.opcodes.OP_0!, bitcoin.opcodes.OP_IF!, commitment, bitcoin.opcodes.OP_ENDIF!]);
}

function statePath(name: string) {
  mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
  return join(STATE_DIR, `${name.replace(/[^A-Z]/g, "")}.json`);
}

async function commit(name: string, symbol: string, divisibility: number, premine: bigint) {
  if (!/^[A-Z]+(•[A-Z]+)*$/.test(name) || name.replace(/•/g, "").length > 26) throw new Error("name must be A–Z with optional • spacers");
  const kp = key();
  const w = wallet(kp);
  const { encodedRunestone, etchingCommitment } = encodeRunestone({ etching: { runeName: name, symbol, divisibility, premine } });
  if (!etchingCommitment) throw new Error("no etching commitment returned");
  const leaf = etchingScript(w.internal, etchingCommitment);
  const tree = { output: leaf };
  const reveal = bitcoin.payments.p2tr({ internalPubkey: w.internal, scriptTree: tree, redeem: { output: leaf, redeemVersion: 0xc0 }, network });

  const revealVsize = 200n + BigInt(encodedRunestone.length);
  const commitValue = POSTAGE + revealVsize * FEE_RATE;
  // Unconfirmed outputs are only safe when we made them (our own change). A third party, such as a faucet,
  // can replace its payment with RBF and orphan every commit chained on it.
  const utxos: Utxo[] = [];
  for (const u of await api<Utxo[]>(`/address/${w.address}/utxo`)) {
    if (u.status.confirmed) utxos.push(u);
    else if ((await api<{ vin: { prevout: { scriptpubkey_address?: string } }[] }>(`/tx/${u.txid}`)).vin.every((i) => i.prevout.scriptpubkey_address === w.address)) utxos.push(u);
  }
  const psbt = new bitcoin.Psbt({ network });
  let inValue = 0n;
  for (const u of utxos) {
    psbt.addInput({ hash: u.txid, index: u.vout, witnessUtxo: { script: w.output, value: BigInt(u.value) }, tapInternalKey: w.internal });
    inValue += BigInt(u.value);
    if (inValue > commitValue + 2000n) break;
  }
  const fee = (110n + 58n * BigInt(psbt.inputCount)) * FEE_RATE;
  const change = inValue - commitValue - fee;
  if (change < 0n) throw new Error(`wallet ${w.address} has ${inValue} sats confirmed; needs ${commitValue + fee}`);
  psbt.addOutput({ address: reveal.address!, value: commitValue });
  if (change >= POSTAGE) psbt.addOutput({ address: w.address, value: change });
  psbt.signAllInputs(w.tweaked).finalizeAllInputs();
  const tx = psbt.extractTransaction();
  const txid = await api<string>("/tx", { method: "POST", body: tx.toHex() });
  writeFileSync(
    statePath(name),
    JSON.stringify({ name, symbol, divisibility, premine: premine.toString(), commitTxid: txid, commitValue: commitValue.toString(), runestone: hex(encodedRunestone), leaf: hex(leaf) }, null, 2),
    { mode: 0o600 },
  );
  console.log(`commit ${txid} → ${reveal.address} (${commitValue} sats). Reveal after ${COMMIT_CONFIRMATIONS} confirmations.`);
}

async function revealCmd(name: string) {
  const s = JSON.parse(readFileSync(statePath(name), "utf8"));
  if (s.revealTxid) return console.log(`already revealed: ${s.revealTxid}`);
  const kp = key();
  const w = wallet(kp);
  const status = await api<{ confirmed: boolean; block_height?: number }>(`/tx/${s.commitTxid}/status`);
  const tip = Number(await api<string>("/blocks/tip/height"));
  const confs = status.confirmed && status.block_height ? tip - status.block_height + 1 : 0;
  // The reveal lands in the next block at the earliest, so it will have one more confirmation than now.
  if (confs + 1 < COMMIT_CONFIRMATIONS) return console.log(`commit has ${confs} confirmations; wait for ${COMMIT_CONFIRMATIONS - 1}`);

  const leaf = Buffer.from(s.leaf, "hex");
  const p = bitcoin.payments.p2tr({ internalPubkey: w.internal, scriptTree: { output: leaf }, redeem: { output: leaf, redeemVersion: 0xc0 }, network });
  const controlBlock = p.witness![p.witness!.length - 1]!;
  const psbt = new bitcoin.Psbt({ network });
  psbt.addInput({
    hash: s.commitTxid,
    index: 0,
    witnessUtxo: { script: p.output!, value: BigInt(s.commitValue) },
    tapLeafScript: [{ leafVersion: 0xc0, script: leaf, controlBlock }],
  });
  psbt.addOutput({ script: Buffer.from(s.runestone, "hex"), value: 0n });
  psbt.addOutput({ address: w.address, value: POSTAGE }); // premine lands here (first non-OP_RETURN output)
  psbt.signInput(0, kp).finalizeInput(0);
  const tx = psbt.extractTransaction();
  const txid = await api<string>("/tx", { method: "POST", body: tx.toHex() });
  writeFileSync(statePath(name), JSON.stringify({ ...s, revealTxid: txid }, null, 2), { mode: 0o600 });
  console.log(`reveal ${txid} (vsize ${tx.virtualSize()}, fee ${BigInt(s.commitValue) - POSTAGE} sats)`);
}

/** Sends AMOUNT base units of an etched Rune to ADDRESS with an edict; the rest stays with us via the pointer. */
async function transfer(name: string, amount: bigint, to: string) {
  const s = JSON.parse(readFileSync(statePath(name), "utf8"));
  if (!s.revealTxid) throw new Error("not revealed yet");
  const kp = key();
  const w = wallet(kp);
  const status = await api<{ confirmed: boolean; block_height?: number; block_hash?: string }>(`/tx/${s.revealTxid}/status`);
  if (!status.confirmed) throw new Error("reveal not confirmed yet");
  const txids = await api<string[]>(`/block/${status.block_hash}/txids`);
  const runeId = { block: BigInt(status.block_height!), tx: txids.indexOf(s.revealTxid) };
  const held = BigInt(s.held ?? s.premine);
  if (amount <= 0n || amount > held) throw new Error(`can send 1..${held}`);
  const [runeTx, runeVout] = (s.runeOutpoint ?? `${s.revealTxid}:1`).split(":");
  // Rune outputs carry 546 sats; fees come from a plain BTC output so no other Rune is moved by accident.
  const fee = (await api<Utxo[]>(`/address/${w.address}/utxo`)).find((u) => u.status.confirmed && u.value > 10_000);
  if (!fee) throw new Error("no confirmed BTC output above 10,000 sats for fees");
  const { encodedRunestone } = encodeRunestone({ edicts: [{ id: runeId, amount, output: 1 }], pointer: 2 });
  const psbt = new bitcoin.Psbt({ network });
  psbt.addInput({ hash: runeTx!, index: Number(runeVout), witnessUtxo: { script: w.output, value: POSTAGE }, tapInternalKey: w.internal });
  psbt.addInput({ hash: fee.txid, index: fee.vout, witnessUtxo: { script: w.output, value: BigInt(fee.value) }, tapInternalKey: w.internal });
  const txFee = (200n + BigInt(encodedRunestone.length)) * FEE_RATE;
  psbt.addOutput({ script: Buffer.from(encodedRunestone), value: 0n });
  psbt.addOutput({ address: to, value: POSTAGE });
  psbt.addOutput({ address: w.address, value: POSTAGE }); // remaining runes (pointer)
  psbt.addOutput({ address: w.address, value: POSTAGE + BigInt(fee.value) - POSTAGE * 2n - txFee });
  psbt.signAllInputs(w.tweaked).finalizeAllInputs();
  const tx = psbt.extractTransaction();
  const txid = await api<string>("/tx", { method: "POST", body: tx.toHex() });
  writeFileSync(statePath(name), JSON.stringify({ ...s, runeOutpoint: `${txid}:2`, held: (held - amount).toString() }, null, 2), { mode: 0o600 });
  console.log(`transfer ${txid} ${amount} of ${runeId.block}:${runeId.tx} → ${to}`);
}

/** Offline: builds and signs a reveal for a throwaway key and checks it decodes to the intended etching. */
function selfcheck() {
  const kp = ECPair.makeRandom({ network });
  const internal = xOnly(kp.publicKey);
  const { encodedRunestone, etchingCommitment } = encodeRunestone({ etching: { runeName: "SELF•CHECK•STONE", symbol: "ᛟ", divisibility: 2, premine: 100000n } });
  const leaf = etchingScript(internal, etchingCommitment!);
  const p = bitcoin.payments.p2tr({ internalPubkey: internal, scriptTree: { output: leaf }, redeem: { output: leaf, redeemVersion: 0xc0 }, network });
  const psbt = new bitcoin.Psbt({ network });
  psbt.addInput({ hash: "11".repeat(32), index: 0, witnessUtxo: { script: p.output!, value: 2000n }, tapLeafScript: [{ leafVersion: 0xc0, script: leaf, controlBlock: p.witness![p.witness!.length - 1]! }] });
  psbt.addOutput({ script: Buffer.from(encodedRunestone), value: 0n });
  psbt.addOutput({ address: bitcoin.payments.p2tr({ internalPubkey: internal, network }).address!, value: POSTAGE });
  psbt.signInput(0, kp).finalizeInput(0);
  const tx = psbt.extractTransaction();
  const art = tryDecodeRunestone({ vout: tx.outs.map((o) => ({ scriptPubKey: { hex: hex(o.script) } })) });
  if (!art || !isRunestone(art) || art.etching?.runeName !== "SELF•CHECK•STONE" || art.etching.premine !== 100000n) throw new Error("runestone did not round-trip");
  const witnessScript = Buffer.from(tx.ins[0]!.witness[1]!);
  if (!witnessScript.includes(etchingCommitment!)) throw new Error("commitment missing from the tapscript");
  console.log(`selfcheck ok: reveal vsize ${tx.virtualSize()}, runestone ${encodedRunestone.length} bytes`);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "selfcheck") {
  selfcheck();
} else if (cmd === "address") {
  const w = wallet(key());
  console.log(w.address);
  const utxos = await api<Utxo[]>(`/address/${w.address}/utxo`);
  console.log(`confirmed=${utxos.filter((u) => u.status.confirmed).reduce((a, u) => a + u.value, 0)} pending=${utxos.filter((u) => !u.status.confirmed).reduce((a, u) => a + u.value, 0)} sats`);
} else if (cmd === "commit") {
  await commit(args[0]!, args[1]!, Number(args[2]), BigInt(args[3]!));
} else if (cmd === "transfer") {
  await transfer(args[0]!, BigInt(args[1]!), args[2]!);
} else if (cmd === "p2wpkh") {
  console.log(bitcoin.payments.p2wpkh({ pubkey: Buffer.from(key().publicKey), network }).address);
} else if (cmd === "reveal") {
  await revealCmd(args[0]!);
} else {
  console.log("usage: etch-signet.ts address | commit NAME SYMBOL DIVISIBILITY PREMINE | reveal NAME");
}
