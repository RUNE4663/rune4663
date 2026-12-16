import { describe, expect, it } from "vitest";
import { concatHex, encodeFunctionData, parseEther, toHex } from "viem";
import { bidKey, NOTE_BYTES, openBid, sealBid } from "./sealed-bid";

const sig = toHex(new Uint8Array(65).fill(7));
const abi = [{ type: "function", name: "commit", inputs: [{ type: "uint256" }, { type: "bytes32" }], outputs: [], stateMutability: "payable" }] as const;

describe("sealed bid note", () => {
  it("opens from the tail of the commit calldata with the same wallet signature", async () => {
    const salt = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const note = await sealBid(bidKey(sig).publicKey, parseEther("0.042"), salt);
    expect((note.length - 2) / 2).toBe(NOTE_BYTES);
    const input = concatHex([encodeFunctionData({ abi, functionName: "commit", args: [1n, salt] }), note]);
    expect(await openBid(bidKey(sig).secretKey, input)).toEqual({ amount: parseEther("0.042"), salt });
  });
  it("returns null for another wallet or a commit without a note", async () => {
    const note = await sealBid(bidKey(sig).publicKey, 1n, toHex(new Uint8Array(32)));
    expect(await openBid(bidKey(toHex(new Uint8Array(65).fill(9))).secretKey, note)).toBeNull();
    expect(await openBid(bidKey(sig).secretKey, encodeFunctionData({ abi, functionName: "commit", args: [1n, toHex(new Uint8Array(32))] }))).toBeNull();
  });
});
