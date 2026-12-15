import { describe, expect, it } from "vitest";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { hexToBytes, keccak256 } from "viem";
import { keyHash, newPq, openRecovery, pqSign, sealRecovery } from "./pq-client";

describe("pq client", () => {
  it("signs a digest the server-side verifier accepts", () => {
    const k = newPq();
    const digest = keccak256("0x1234");
    const sig = pqSign(k, digest);
    expect(ml_dsa65.verify(hexToBytes(sig), hexToBytes(digest), hexToBytes(k.publicKey))).toBe(true);
  });
  it("recovers the same key from the sealed payload", async () => {
    const k = newPq();
    const { payload, recoverySecret } = await sealRecovery(k);
    expect((payload.length - 2) / 2).toBeLessThanOrEqual(4096);
    const back = await openRecovery(payload, recoverySecret);
    expect(keyHash(back)).toBe(keyHash(k));
  });
});
