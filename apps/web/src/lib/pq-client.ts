"use client";

import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { bytesToHex, hexToBytes, keccak256, type Hex } from "viem";

const KEY = `rune4663-pq-${process.env.NEXT_PUBLIC_NETWORK ?? "testnet"}`;
export type PqKeys = { seed: Hex; publicKey: Hex };

export function loadPq(): PqKeys | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as PqKeys | null;
  } catch {
    return null;
  }
}
export function savePq(k: PqKeys) {
  localStorage.setItem(KEY, JSON.stringify(k));
}
export function fromSeed(seed: Uint8Array): PqKeys {
  const { publicKey } = ml_dsa65.keygen(seed);
  return { seed: bytesToHex(seed), publicKey: bytesToHex(publicKey) };
}
export const newPq = () => fromSeed(crypto.getRandomValues(new Uint8Array(32)));
export const keyHash = (k: PqKeys) => keccak256(k.publicKey);
export function pqSign(k: PqKeys, digest: Hex): Hex {
  const { secretKey } = ml_dsa65.keygen(hexToBytes(k.seed));
  return bytesToHex(ml_dsa65.sign(hexToBytes(digest), secretKey));
}

/**
 * Recovery payload: ML-KEM-768 encapsulates a key to a recovery key the user keeps offline,
 * AES-256-GCM seals the ML-DSA seed with it. Only the ciphertext goes on-chain.
 */
export async function sealRecovery(k: PqKeys) {
  const rec = ml_kem768.keygen(crypto.getRandomValues(new Uint8Array(64)));
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(rec.publicKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aes = await crypto.subtle.importKey("raw", sharedSecret, "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, new Uint8Array(hexToBytes(k.seed))));
  const payload = new Uint8Array(cipherText.length + iv.length + sealed.length);
  payload.set(cipherText, 0);
  payload.set(iv, cipherText.length);
  payload.set(sealed, cipherText.length + iv.length);
  return { payload: bytesToHex(payload), recoverySecret: bytesToHex(rec.secretKey) };
}

export async function openRecovery(payload: Hex, recoverySecret: Hex): Promise<PqKeys> {
  const b = hexToBytes(payload);
  const ct = b.slice(0, 1088), iv = b.slice(1088, 1100), sealed = b.slice(1100);
  const shared = ml_kem768.decapsulate(ct, hexToBytes(recoverySecret));
  const aes = await crypto.subtle.importKey("raw", shared, "AES-GCM", false, ["decrypt"]);
  const seed = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aes, sealed));
  return fromSeed(seed);
}
