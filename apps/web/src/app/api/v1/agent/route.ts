import { z } from "zod";
import { agentLog, POLICY, runAgent } from "@/server/agent";
import { allow, clientIp } from "@/server/ratelimit";
import { fail, ok } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return ok({ policy: POLICY, log: await agentLog() });
}

export async function POST(req: Request) {
  if (!allow(`agent:${clientIp(req)}`, 4)) return fail(429, "rate_limited", "Agent requests are limited to 4 per minute");
  const p = z.object({ action: z.string().max(40), artifactId: z.number().int().positive() }).safeParse(await req.json().catch(() => null));
  if (!p.success) return fail(400, "invalid", "Send an action and an artifact id");
  const r = await runAgent(p.data.action, p.data.artifactId);
  return ok({ id: r.id, status: r.status, reason: r.reason, output: r.output });
}
