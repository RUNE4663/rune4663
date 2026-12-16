import { afterEach, describe, expect, it, vi } from "vitest";
import * as bitcoin from "bitcoinjs-lib";
import { isRunestone, tryDecodeRunestone } from "@magiceden-oss/runestone-lib";
import { etchCostSats, etchedOnBitcoin, minimumNameLength, nameProblem, POSTAGE, runestoneFor, satsToWei } from "@rune4663/core/etch";
import { buildCommit, buildReveal, newWif, relayWallet } from "@rune4663/core/etch-tx";
import { MIN_RUNWAY_SECONDS, nextStep } from "./relay.ts";

describe("relay next step", () => {
  const deadline = 1_000_000n;
  it("commits only with enough runway before the deadline", () => {
    expect(nextStep(null, deadline, deadline - BigInt(MIN_RUNWAY_SECONDS) - 1n)).toBe("commit");
    expect(nextStep(null, deadline, deadline - 60n)).toBe("too_late");
  });
  it("reveals after a commit and fulfils after a reveal, until the deadline", () => {
    expect(nextStep({ commitTxid: "c", revealTxid: null }, deadline, deadline - 60n)).toBe("reveal");
    expect(nextStep({ commitTxid: "c", revealTxid: "r" }, deadline, deadline)).toBe("fulfill");
    expect(nextStep({ commitTxid: "c", revealTxid: "r" }, deadline, deadline + 1n)).toBe("too_late");
  });
});

describe("etch rules and pricing", () => {
  it("follows the mainnet name unlock schedule", () => {
    expect(minimumNameLength(839_000, "mainnet")).toBe(13);
    expect(minimumNameLength(840_000, "mainnet")).toBe(13);
    expect(minimumNameLength(857_499, "mainnet")).toBe(12);
    expect(minimumNameLength(980_000, "mainnet")).toBe(5);
    expect(minimumNameLength(1_050_000, "mainnet")).toBe(1);
    expect(minimumNameLength(200_000, "signet")).toBe(1);
  });
  it("refuses reserved and locked names", () => {
    expect(nameProblem("ABCDEFGHIJKLMNOPQRSTUVWXYZA", 300_000, "signet")).toMatch(/reserved/);
    expect(nameProblem("RUNE", 980_000, "mainnet")).toMatch(/locked/);
    expect(nameProblem("RUNESTONE", 980_000, "mainnet")).toBeNull();
  });
  it("converts sats to wei with the buffer, rounded up to a micro-ETH", () => {
    expect(satsToWei(100_000_000n, 32)).toBe(32n * 10n ** 18n); // 1 BTC at 32 ETH/BTC
    expect(satsToWei(10_000n, 30, 2000n)).toBe(3_600_000_000_000_000n); // 0.0001 BTC × 30 × 1.2
    expect(satsToWei(1n, 30) % 10n ** 12n).toBe(0n);
  });
  it("prices enough sats for the transactions it builds", () => {
    const w = relayWallet(newWif("signet"), "signet");
    const e = { name: "RELAYCHECKSTONE", symbol: "ᚱ", divisibility: 0, premine: 21_000_000n };
    const feeRate = 7n;
    const c = buildCommit(w, e, [{ txid: "ab".repeat(32), vout: 0, value: 80_000, status: { confirmed: true } }], feeRate);
    const r = buildReveal(w, e, { txid: c.txid, value: c.commitValue }, w.address);
    const commitTx = bitcoin.Transaction.fromHex(c.hex);
    expect(BigInt(commitTx.virtualSize()) * feeRate).toBeLessThanOrEqual(c.fee);
    expect(BigInt(r.vsize) * feeRate).toBeLessThanOrEqual(c.commitValue - POSTAGE);
    expect(etchCostSats(runestoneFor(e).runestone.length, feeRate)).toBe(c.fee + c.commitValue);
    const art = tryDecodeRunestone({ vout: bitcoin.Transaction.fromHex(r.hex).outs.map((o) => ({ scriptPubKey: { hex: Buffer.from(o.script).toString("hex") } })) });
    expect(art && isRunestone(art) && art.etching?.runeName).toBe("RELAYCHECKSTONE");
  });
  it("never spends a 546-sat Rune output as fee money", () => {
    const w = relayWallet(newWif("signet"), "signet");
    const e = { name: "RELAYCHECKSTONE", symbol: "ᚱ", divisibility: 0, premine: 1n };
    expect(() => buildCommit(w, e, [{ txid: "cd".repeat(32), vout: 1, value: 546, status: { confirmed: true } }], 2n)).toThrow(/spendable/);
  });
});

describe("bitcoin-wide name check", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
  it("flags a mainnet name the index knows and passes an unknown one", async () => {
    reply(200, { code: 0, data: { rune: "UNCOMMONGOODS" } });
    expect(await etchedOnBitcoin("UNCOMMONGOODS", "mainnet")).toBe(true);
    reply(200, { code: 0, data: null });
    expect(await etchedOnBitcoin("ZZQXJWVKPLMRT", "mainnet")).toBe(false);
  });
  it("refuses to answer when the index fails, and skips Signet", async () => {
    reply(429, { code: -1 });
    await expect(etchedOnBitcoin("ANYNAMEHERE", "mainnet")).rejects.toThrow(/rune index/);
    expect(await etchedOnBitcoin("ANYNAMEHERE", "signet")).toBe(false);
  });
});
