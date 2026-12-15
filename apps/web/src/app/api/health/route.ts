import { db } from "@rune4663/db";
import { network } from "@/config/networks";
import { publicClient } from "@/server/chain";

export const dynamic = "force-dynamic";

/** Checks the database, the RPC and how far the indexer trails the chain head. */
export async function GET() {
  const checks: Record<string, { ok: boolean; detail: string }> = {};
  let head: bigint | null = null;
  try {
    await db().$queryRaw`SELECT 1`;
    checks.database = { ok: true, detail: "reachable" };
  } catch (e) {
    checks.database = { ok: false, detail: e instanceof Error ? e.message.slice(0, 120) : "error" };
  }
  try {
    const client = publicClient();
    const [id, block] = await Promise.all([client.getChainId(), client.getBlockNumber()]);
    head = block;
    checks.rpc = { ok: id === network.chainId, detail: `chain ${id} block ${block}` };
  } catch (e) {
    checks.rpc = { ok: false, detail: e instanceof Error ? e.message.slice(0, 120) : "error" };
  }
  try {
    const c = await db().indexerCursor.findFirst({ orderBy: { updatedAt: "desc" } });
    const lag = c && head != null ? head - c.lastBlock : null;
    checks.indexer = { ok: c != null && lag != null && lag < 2400n, detail: c ? `block ${c.lastBlock}, ${lag ?? "?"} behind head` : "no cursor yet" };
  } catch {
    checks.indexer = { ok: false, detail: "cursor unreadable" };
  }
  const healthy = Object.values(checks).every((c) => c.ok);
  return Response.json({ status: healthy ? "ok" : "degraded", network: network.key, chainId: network.chainId, checks }, { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
