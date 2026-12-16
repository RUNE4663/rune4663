import { z } from "zod";
import { network } from "@/config/networks";
import { env } from "@/server/env";
import { allow, clientIp } from "@/server/ratelimit";

export const dynamic = "force-dynamic";

const ALLOWED = new Set([
  "eth_chainId", "net_version", "eth_blockNumber", "eth_call", "eth_estimateGas", "eth_getBalance", "eth_getCode",
  "eth_getTransactionReceipt", "eth_getTransactionByHash", "eth_getTransactionCount", "eth_gasPrice",
  "eth_maxPriorityFeePerGas", "eth_feeHistory", "eth_getBlockByNumber",
]);
const call = z.object({ jsonrpc: z.literal("2.0"), id: z.union([z.number(), z.string(), z.null()]), method: z.string(), params: z.array(z.unknown()).optional() });
const body = z.union([call, z.array(call).max(20)]);

const batchAddress = network.deployment?.contracts.batch.proxy.toLowerCase();
const batchLogs = (params: unknown[] | undefined) => {
  const f = params?.[0] as { address?: unknown } | undefined;
  return Boolean(batchAddress) && typeof f?.address === "string" && f.address.toLowerCase() === batchAddress;
};

/** Read-only JSON-RPC relay: keeps the upstream endpoint server-side and rate-limited. */
export async function POST(req: Request) {
  if (!allow(`rpc:${clientIp(req)}`, 600)) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32005, message: "rate limited" } }, { status: 429 });
  const text = await req.text();
  if (text.length > 64_000) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "request too large" } }, { status: 413 });
  let parsed: z.infer<typeof body>;
  try {
    parsed = body.parse(JSON.parse(text));
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "invalid request" } }, { status: 400 });
  }
  for (const c of Array.isArray(parsed) ? parsed : [parsed]) {
    // Logs only for the Blind Batch contract: a wallet finds its own commit to reopen its sealed bid.
    if (c.method === "eth_getLogs" && batchLogs(c.params)) continue;
    if (!ALLOWED.has(c.method)) return Response.json({ jsonrpc: "2.0", id: c.id, error: { code: -32601, message: `method ${c.method} not available` } }, { status: 403 });
  }
  const upstream = await fetch(env().RPC_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(parsed), signal: AbortSignal.timeout(15_000) });
  return new Response(await upstream.text(), { status: upstream.status, headers: { "content-type": "application/json", "Cache-Control": "no-store" } });
}
