import { describe, expect, it } from "vitest";

describe("market widget", () => {
  it("draws no sparkline from one candle and scales several into the box", async () => {
    (globalThis as { HTMLElement?: unknown }).HTMLElement ??= class {};
    // @ts-expect-error plain JS module served from /sdk
    const { spark } = (await import("../../../../packages/sdk/src/widget.js")) as { spark: (c: number[]) => string };
    expect(spark([1])).toBe("");
    expect(spark([1, 2, 3])).toContain('points="0.0,42.0 150.0,22.0 300.0,2.0"');
    expect(spark([5, 5])).toContain("polyline");
  });
});
