import { describe, expect, it } from "vitest";
import { fmtPrice, fmtDuration } from "./format";

describe("fmtPrice", () => {
  it("uses subscript zeros for tiny prices", () => {
    expect(fmtPrice(0.0000003713)).toBe("0.0₆3713");
    expect(fmtPrice(0.00001234)).toBe("0.0₄1234");
  });
  it("keeps normal prices readable", () => {
    expect(fmtPrice(0.0123)).toBe("0.0123");
    expect(fmtPrice(1.5)).toBe("1.5");
  });
  it("formats durations", () => {
    expect(fmtDuration(600)).toBe("10m");
    expect(fmtDuration(86400)).toBe("1d");
  });
});
