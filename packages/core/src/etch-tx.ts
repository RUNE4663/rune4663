// Builds and signs the commit and reveal transactions of a Rune etching. Pure: no network calls, no key storage.
import * as ecc from "@bitcoinerlab/secp256k1";
import * as bitcoin from "bitcoinjs-lib";
import { ECPairFactory, type ECPairInterface } from "ecpair";
import { commitVsize, POSTAGE, revealVsize, runestoneFor, type Etching } from "./etch";

bitcoin.initEccLib(ecc);
const ECPair = ECPairFactory(ecc);

export type BtcNetwork = "mainnet" | "signet";
export const btcParams = (n: BtcNetwork) => (n === "mainnet" ? bitcoin.networks.bitcoin : bitcoin.networks.testnet); // Signet uses testnet encoding (tb1…)
export const newWif = (n: BtcNetwork) => ECPair.makeRandom({ network: btcParams(n) }).toWIF();

export type Utxo = { txid: string; vout: number; value: number; status: { confirmed: boolean } };
export type RelayWallet = ReturnType<typeof relayWallet>;

const xOnly = (pub: Uint8Array) => Buffer.from(pub.subarray(1, 33));

export function relayWallet(wif: string, n: BtcNetwork) {
  const network = btcParams(n);
  const kp: ECPairInterface = ECPair.fromWIF(wif, network);
  const internal = xOnly(kp.publicKey);
  const p2tr = bitcoin.payments.p2tr({ internalPubkey: internal, network });
  const tweaked = kp.tweak(bitcoin.crypto.taggedHash("TapTweak", internal));
  return { kp, network, internal, address: p2tr.address!, output: Buffer.from(p2tr.output!), tweaked };
}

/** Taproot leaf that reveals the name commitment; spending it needs our signature. */
function plan(w: RelayWallet, e: Etching) {
  const { runestone, commitment } = runestoneFor(e);
  const o = bitcoin.opcodes;
  const leaf = bitcoin.script.compile([w.internal, o.OP_CHECKSIG!, o.OP_0!, o.OP_IF!, commitment, o.OP_ENDIF!]);
  const payment = bitcoin.payments.p2tr({ internalPubkey: w.internal, scriptTree: { output: leaf }, redeem: { output: leaf, redeemVersion: 0xc0 }, network: w.network });
  return { runestone, commitment, leaf: Buffer.from(leaf), payment };
}

// Rune outputs carry 546 sats; spending one as fee money would move its Runes, so only plain BTC outputs are used.
export const spendable = (utxos: Utxo[]) => utxos.filter((u) => u.value > 10_000).sort((a, b) => b.value - a.value);

export function buildCommit(w: RelayWallet, e: Etching, utxos: Utxo[], feeRate: bigint) {
  const p = plan(w, e);
  const commitValue = POSTAGE + revealVsize(p.runestone.length) * feeRate;
  const psbt = new bitcoin.Psbt({ network: w.network });
  let inValue = 0n;
  for (const u of spendable(utxos)) {
    psbt.addInput({ hash: u.txid, index: u.vout, witnessUtxo: { script: w.output, value: BigInt(u.value) }, tapInternalKey: w.internal });
    inValue += BigInt(u.value);
    if (inValue >= commitValue + commitVsize(psbt.inputCount) * feeRate + POSTAGE) break;
  }
  const fee = commitVsize(psbt.inputCount) * feeRate;
  const change = inValue - commitValue - fee;
  if (change < 0n) throw new Error(`relay wallet holds ${inValue} spendable sats; this etch needs ${commitValue + fee}`);
  psbt.addOutput({ address: p.payment.address!, value: commitValue });
  if (change >= POSTAGE) psbt.addOutput({ address: w.address, value: change });
  psbt.signAllInputs(w.tweaked).finalizeAllInputs();
  const tx = psbt.extractTransaction();
  return { hex: tx.toHex(), txid: tx.getId(), commitValue, fee };
}

/** Spends the commit output through the leaf: OP_RETURN runestone first, premine to `premineTo` (first non-OP_RETURN output). */
export function buildReveal(w: RelayWallet, e: Etching, commit: { txid: string; value: bigint }, premineTo: string) {
  const p = plan(w, e);
  const controlBlock = p.payment.witness![p.payment.witness!.length - 1]!;
  const psbt = new bitcoin.Psbt({ network: w.network });
  psbt.addInput({ hash: commit.txid, index: 0, witnessUtxo: { script: p.payment.output!, value: commit.value }, tapLeafScript: [{ leafVersion: 0xc0, script: p.leaf, controlBlock }] });
  psbt.addOutput({ script: p.runestone, value: 0n });
  psbt.addOutput({ address: premineTo, value: POSTAGE });
  psbt.signInput(0, w.kp).finalizeInput(0);
  const tx = psbt.extractTransaction();
  return { hex: tx.toHex(), txid: tx.getId(), vsize: tx.virtualSize(), commitment: p.commitment };
}
