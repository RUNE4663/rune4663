// Etches a Rune on Bitcoin Signet with a commit–reveal pair, for testnet launches.
// Signet only. The key lives in ~/.rune4663-secrets/signet.env (SIGNET_WIF) and is never printed.
//
//   pnpm tsx scripts/etch-signet.ts address
//   pnpm tsx scripts/etch-signet.ts commit EMBER•FORGE ᛖ 2 2100000000
//   pnpm tsx scripts/etch-signet.ts reveal EMBER•FORGE
import { encodeRunestone, isRunestone, tryDecodeRunestone } from "@magiceden-oss/runestone-lib";
import * as bitcoin from "bitcoinjs-lib";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { COMMIT_CONFIRMATIONS, POSTAGE } from "../src/etch.ts";
import { buildCommit, buildReveal, newWif, relayWallet, type Utxo } from "../src/etch-tx.ts";

const network = bitcoin.networks.testnet; // Signet shares testnet address encoding (tb1…)
const API = process.env.SIGNET_API_URL ?? "https://mempool.space/signet/api"; // any Esplora-compatible Signet API
const DIR = join(homedir(), ".rune4663-secrets");
const KEY_FILE = join(DIR, "signet.env");
const STATE_DIR = join(DIR, "etch");
const FEE_RATE = 2n; // sat/vB; Signet blocks are rarely full

function wif(): string {
  if (!existsSync(KEY_FILE)) {
    mkdirSync(DIR, { recursive: true, mode: 0o700 });
    writeFileSync(KEY_FILE, `SIGNET_WIF=${newWif("signet")}\n`, { mode: 0o600 });
  }
  const v = readFileSync(KEY_FILE, "utf8").match(/^SIGNET_WIF=(\S+)$/m)?.[1];
  if (!v) throw new Error(`SIGNET_WIF missing in ${KEY_FILE}`);
  return v;
}
const wallet = () => relayWallet(wif(), "signet");

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, init);
  const body = await res.text();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${body.slice(0, 200)}`);
  return (body.startsWith("{") || body.startsWith("[") ? JSON.parse(body) : body) as T;
}

function statePath(name: string) {
  mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
  return join(STATE_DIR, `${name.replace(/[^A-Z]/g, "")}.json`);
}

/** Confirmed outputs, plus unconfirmed ones we made ourselves: a third party (a faucet) can RBF its payment and orphan our chain. */
async function ownUtxos(address: string) {
  const out: Utxo[] = [];
  for (const u of await api<Utxo[]>(`/address/${address}/utxo`)) {
    if (u.status.confirmed) out.push(u);
    else if ((await api<{ vin: { prevout: { scriptpubkey_address?: string } }[] }>(`/tx/${u.txid}`)).vin.every((i) => i.prevout.scriptpubkey_address === address)) out.push(u);
  }
  return out;
}

async function commit(name: string, symbol: string, divisibility: number, premine: bigint) {
  if (!/^[A-Z]+(•[A-Z]+)*$/.test(name) || name.replace(/•/g, "").length > 26) throw new Error("name must be A–Z with optional • spacers");
  const w = wallet();
  const e = { name, symbol, divisibility, premine };
  const c = buildCommit(w, e, await ownUtxos(w.address), FEE_RATE);
  const txid = await api<string>("/tx", { method: "POST", body: c.hex });
  writeFileSync(statePath(name), JSON.stringify({ name, symbol, divisibility, premine: premine.toString(), commitTxid: txid, commitValue: c.commitValue.toString() }, null, 2), { mode: 0o600 });
  console.log(`commit ${txid} (${c.commitValue} sats). Reveal after ${COMMIT_CONFIRMATIONS} confirmations.`);
}

async function revealCmd(name: string) {
  const s = JSON.parse(readFileSync(statePath(name), "utf8"));
  if (s.revealTxid) return console.log(`already revealed: ${s.revealTxid}`);
  const w = wallet();
  const status = await api<{ confirmed: boolean; block_height?: number }>(`/tx/${s.commitTxid}/status`);
  const tip = Number(await api<string>("/blocks/tip/height"));
  const confs = status.confirmed && status.block_height ? tip - status.block_height + 1 : 0;
  // The reveal lands in the next block at the earliest, so it will have one more confirmation than now.
  if (confs + 1 < COMMIT_CONFIRMATIONS) return console.log(`commit has ${confs} confirmations; wait for ${COMMIT_CONFIRMATIONS - 1}`);
  const r = buildReveal(w, { name: s.name, symbol: s.symbol, divisibility: s.divisibility, premine: BigInt(s.premine) }, { txid: s.commitTxid, value: BigInt(s.commitValue) }, w.address);
  const txid = await api<string>("/tx", { method: "POST", body: r.hex });
  writeFileSync(statePath(name), JSON.stringify({ ...s, revealTxid: txid }, null, 2), { mode: 0o600 });
  console.log(`reveal ${txid} (vsize ${r.vsize}, fee ${BigInt(s.commitValue) - POSTAGE} sats)`);
}

/** Sends AMOUNT base units of an etched Rune to ADDRESS with an edict; the rest stays with us via the pointer. */
async function transfer(name: string, amount: bigint, to: string) {
  const s = JSON.parse(readFileSync(statePath(name), "utf8"));
  if (!s.revealTxid) throw new Error("not revealed yet");
  const w = wallet();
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

/** Offline: builds and signs a commit and reveal for a throwaway key and checks the reveal decodes to the intended etching. */
function selfcheck() {
  const w = relayWallet(newWif("signet"), "signet");
  const e = { name: "SELFCHECKSTONE", symbol: "ᛟ", divisibility: 2, premine: 100000n };
  const utxos: Utxo[] = [{ txid: "22".repeat(32), vout: 1, value: 546, status: { confirmed: true } }, { txid: "11".repeat(32), vout: 0, value: 50_000, status: { confirmed: true } }];
  const c = buildCommit(w, e, utxos, FEE_RATE);
  const commitTx = bitcoin.Transaction.fromHex(c.hex);
  if (commitTx.ins.length !== 1 || Buffer.from(commitTx.ins[0]!.hash).reverse().toString("hex") !== "11".repeat(32)) throw new Error("commit spent a Rune-carrying 546-sat output");
  const r = buildReveal(w, e, { txid: c.txid, value: c.commitValue }, w.address);
  const tx = bitcoin.Transaction.fromHex(r.hex);
  const art = tryDecodeRunestone({ vout: tx.outs.map((o) => ({ scriptPubKey: { hex: Buffer.from(o.script).toString("hex") } })) });
  if (!art || !isRunestone(art) || art.etching?.runeName !== "SELFCHECKSTONE" || art.etching.premine !== 100000n) throw new Error("runestone did not round-trip");
  if (!Buffer.from(tx.ins[0]!.witness[1]!).includes(r.commitment)) throw new Error("commitment missing from the tapscript");
  if (c.commitValue - POSTAGE < BigInt(r.vsize) * FEE_RATE) throw new Error("commit output does not cover the reveal fee");
  console.log(`selfcheck ok: commit fee ${c.fee} sats, reveal vsize ${r.vsize}`);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "selfcheck") {
  selfcheck();
} else if (cmd === "address") {
  const w = wallet();
  console.log(w.address);
  const utxos = await api<Utxo[]>(`/address/${w.address}/utxo`);
  console.log(`confirmed=${utxos.filter((u) => u.status.confirmed).reduce((a, u) => a + u.value, 0)} pending=${utxos.filter((u) => !u.status.confirmed).reduce((a, u) => a + u.value, 0)} sats`);
} else if (cmd === "commit") {
  await commit(args[0]!, args[1]!, Number(args[2]), BigInt(args[3]!));
} else if (cmd === "transfer") {
  await transfer(args[0]!, BigInt(args[1]!), args[2]!);
} else if (cmd === "p2wpkh") {
  console.log(bitcoin.payments.p2wpkh({ pubkey: Buffer.from(wallet().kp.publicKey), network }).address);
} else if (cmd === "reveal") {
  await revealCmd(args[0]!);
} else {
  console.log("usage: etch-signet.ts address | commit NAME SYMBOL DIVISIBILITY PREMINE | reveal NAME");
}
