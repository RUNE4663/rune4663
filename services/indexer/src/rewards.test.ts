import { describe, expect, it } from "vitest";
import { allocate } from "./rewards.ts";

const E = 10n ** 18n;
describe("allocate", () => {
  it("weights by balance and time held, never exceeding the pool", () => {
    const r = allocate([{ address: "0xa", balance: 100n, heldSeconds: 3600 }, { address: "0xb", balance: 100n, heldSeconds: 7200 }], E);
    expect(r.total <= E).toBe(true);
    expect(r.rows[1]!.amount).toBeGreaterThan(r.rows[0]!.amount);
  });
  it("caps whales at a quarter and keeps cap × holders ≥ total", () => {
    const hs = [{ address: "0xw", balance: 10_000n, heldSeconds: 86400 }, ...["1", "2", "3", "4"].map((a) => ({ address: "0x" + a, balance: 10n, heldSeconds: 86400 }))];
    const r = allocate(hs, E);
    expect(r.rows.find((x) => x.address === "0xw")!.amount).toBe(E / 4n);
    expect(r.cap * BigInt(r.rows.length) >= r.total).toBe(true);
    expect(r.total <= E).toBe(true);
  });
  it("drops dust", () => {
    const r = allocate([{ address: "0xa", balance: 1n, heldSeconds: 1 }, { address: "0xb", balance: 10n ** 30n, heldSeconds: 86400 }], 10n ** 13n);
    expect(r.rows.every((x) => x.amount >= 10n ** 12n)).toBe(true);
  });
});
