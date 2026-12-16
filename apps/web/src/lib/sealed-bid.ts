import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatHex, hexToBytes, numberToHex, hexToBigInt, type Hex } from "viem";

/**
 * Encrypted claim secret for a Blind Batch bid. The wallet signs a fixed message, the signature seeds an
 * ML-KEM-768 key, and the bid (amount + salt) is sealed to it with AES-256-GCM. The sealed note rides as
 * trailing calldata on the commit transaction: the contract ignores it, the chain keeps it, and only the
 * same wallet can open it again. Nothing is stored server-side.
 */
const MAGIC = "0x52424231" as const; // "RBB1"
const CT = 1088, IV = 12, BODY = 64 + 16; // ML-KEM-768 ciphertext, GCM nonce, (amount ‖ salt) + GCM tag
export const NOTE_BYTES = 4 + CT + IV + BODY;

export const keyMessage = (chainId: number) => `RUNE4663 sealed bid key\nChain ${chainId}\nThis signature stays in your browser. It unlocks your Blind Batch bids.`;

export type BidKey = { publicKey: Uint8Array; secretKey: Uint8Array };
// shortcut: assumes a deterministic (RFC 6979) wallet signature; smart wallets that re-randomise keep the browser copy only.
export const bidKey = (signature: Hex): BidKey => ml_kem768.keygen(sha512(hexToBytes(signature)));

export async function sealBid(publicKey: Uint8Array, amount: bigint, salt: Hex): Promise<Hex> {
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(publicKey);
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const aes = await crypto.subtle.importKey("raw", sharedSecret, "AES-GCM", false, ["encrypt"]);
  const plain = new Uint8Array(hexToBytes(concatHex([numberToHex(amount, { size: 32 }), salt])));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, plain));
  return concatHex([MAGIC, bytesToHex(cipherText), bytesToHex(iv), bytesToHex(body)]);
}

/** Opens the note at the end of a commit transaction's input. Returns null when the input carries none. */
export async function openBid(secretKey: Uint8Array, txInput: Hex): Promise<{ amount: bigint; salt: Hex } | null> {
  const all = hexToBytes(txInput);
  if (all.length < NOTE_BYTES) return null;
  const note = all.slice(all.length - NOTE_BYTES);
  if (bytesToHex(note.slice(0, 4)) !== MAGIC) return null;
  const ct = note.slice(4, 4 + CT), iv = note.slice(4 + CT, 4 + CT + IV), body = note.slice(4 + CT + IV);
  const aes = await crypto.subtle.importKey("raw", ml_kem768.decapsulate(ct, secretKey), "AES-GCM", false, ["decrypt"]);
  try {
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aes, body));
    return { amount: hexToBigInt(bytesToHex(plain.slice(0, 32))), salt: bytesToHex(plain.slice(32)) };
  } catch {
    return null; // sealed to a different wallet key
  }
}
