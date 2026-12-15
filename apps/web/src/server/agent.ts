import "server-only";
import { db } from "@rune4663/db";
import { formatEther } from "viem";
import { network } from "@/config/networks";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const POLICY = {
  name: "narrative-agent/v1",
  allowlist: ["market-digest", "lifecycle-recap"] as const,
  maxActionsPerDay: 48,
  cooldownSecondsPerMarket: 600,
  spendCapWei: "0",
  composer: "deterministic template over indexed data; model step off until a provider key is configured",
};
export type AgentAction = (typeof POLICY.allowlist)[number];

/** Runs one allowlisted action under the policy; every attempt, refused or not, lands in the audit log. */
export async function runAgent(action: string, artifactId: number) {
  const log = (status: string, reason: string, output: object | null = null) =>
    db().agentAction.create({ data: { policy: POLICY.name, action, input: { artifactId, network: network.key }, output: output ?? undefined, status, reason } });

  if (!(POLICY.allowlist as readonly string[]).includes(action)) return log("refused", "action not in allowlist");
  const day = await db().agentAction.count({ where: { status: "done", createdAt: { gt: new Date(Date.now() - 86_400_000) } } });
  if (day >= POLICY.maxActionsPerDay) return log("refused", "daily action budget used");
  const recent = await db().agentAction.findFirst({ where: { status: "done", action, input: { path: ["artifactId"], equals: artifactId }, createdAt: { gt: new Date(Date.now() - POLICY.cooldownSecondsPerMarket * 1000) } } });
  if (recent) return log("refused", "market cooldown active");

  const a = await db().artifact.findUnique({ where: { id: artifactId }, include: { market: true, events: { orderBy: { blockNumber: "asc" } } } });
  if (!a) return log("refused", "unknown artifact");
  if (action === "lifecycle-recap") {
    const steps = a.events.map((e) => `${e.toState} (${e.timestamp.toISOString().slice(0, 16).replace("T", " ")} UTC)`).join(" → ");
    return log("done", "composed", { text: `${a.runeName} lifecycle: ${steps}. Latest receipt ${a.receipt.slice(0, 18)}…` });
  }
  if (!a.market) return log("refused", "no market yet");
  const m = a.market;
  const since = new Date(Date.now() - 86_400_000);
  const day24 = await db().trade.aggregate({ where: { artifactId, timestamp: { gt: since } }, _sum: { ethAmount: true }, _count: true });
  const holders = await db().holder.count({ where: { artifactId, balance: { gt: 0 } } });
  const vol = day24._sum.ethAmount ? formatEther(BigInt(day24._sum.ethAmount.toFixed(0))) : null;
  const text = vol
    ? `${a.symbol}: ${plural(day24._count, "trade")} for ${Number(vol).toPrecision(4)} ETH in 24h, ${plural(holders, "holder")}, ${plural(m.tradeCount, "trade")} since launch. Charter fee ${m.feeBps / 100}%, platform fee 0%.`
    : `${a.symbol}: quiet for 24h. ${plural(m.tradeCount, "trade")} and ${plural(holders, "holder")} since launch. Charter fee ${m.feeBps / 100}%, platform fee 0%.`;
  return log("done", "composed", { text });
}

export async function agentLog(limit = 40) {
  const rows = await db().agentAction.findMany({ orderBy: { createdAt: "desc" }, take: limit });
  return rows.map((r) => ({ id: r.id, action: r.action, input: r.input, output: r.output, status: r.status, reason: r.reason, createdAt: r.createdAt.toISOString() }));
}
