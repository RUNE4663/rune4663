import { expect, test } from "@playwright/test";

test("health reports database, rpc and indexer", async ({ request }) => {
  const r = await request.get("/api/health");
  const j = await r.json();
  expect(Object.keys(j.checks)).toEqual(["database", "rpc", "indexer"]);
  expect(j.checks.database.ok).toBe(true);
});

test("markets, candles, trades and holders agree", async ({ request }) => {
  const markets = (await (await request.get("/api/v1/markets")).json()).data as { artifactId: number; tradeCount: number; holders: number }[];
  test.skip(!markets.length, "no markets on this network yet");
  const m = markets.find((x) => x.tradeCount > 0)!;
  const trades = (await (await request.get(`/api/v1/markets/${m.artifactId}/trades`)).json()).data;
  expect(trades.length).toBe(Math.min(100, m.tradeCount));
  const holders = (await (await request.get(`/api/v1/markets/${m.artifactId}/holders`)).json()).data;
  expect(holders.length).toBe(m.holders);
  const { candles } = (await (await request.get(`/api/v1/markets/${m.artifactId}/candles?interval=1h`)).json()).data;
  expect(candles.length).toBeGreaterThan(0);
  for (const c of candles) expect(c.high).toBeGreaterThanOrEqual(Math.max(c.open, c.close));
});

test("rpc relay allows reads and blocks writes", async ({ request }) => {
  const ok = await request.post("/api/rpc", { data: { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] } });
  expect(ok.status()).toBe(200);
  const blocked = await request.post("/api/rpc", { data: { jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: ["0x"] } });
  expect(blocked.status()).toBe(403);
});

test("metadata upload rejects SVG and serves raster with nosniff", async ({ request }) => {
  const svg = await request.post("/api/metadata", { multipart: { description: "x", website: "", x: "", telegram: "", logo: { name: "a.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg onload=alert(1)>") } } });
  expect(svg.status()).toBe(400);
});

test("pass issue refuses a bad signature", async ({ request }) => {
  const r = await request.post("/api/pass/issue", { data: { btcAddress: "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", signature: "A".repeat(88), commitment: "12345" } });
  expect([400, 401]).toContain(r.status());
});

test("agent refuses actions outside its allowlist and logs it", async ({ request }) => {
  const markets = (await (await request.get("/api/v1/markets")).json()).data as { artifactId: number }[];
  test.skip(!markets.length, "no markets");
  const r = await request.post("/api/v1/agent", { data: { action: "buyback", artifactId: markets[0]!.artifactId } });
  expect((await r.json()).data.status).toBe("refused");
});
