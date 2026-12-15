import { z } from "zod";
import { bitcoin, checkEtching } from "@/server/bitcoin";
import { allow, clientIp } from "@/server/ratelimit";
import { fail, ok } from "@/server/http";

export const dynamic = "force-dynamic";
const body = z.object({ txid: z.string().regex(/^[0-9a-fA-F]{64}$/), name: z.string().regex(/^[A-Z]{1,28}$/).optional(), divisibility: z.number().int().min(0).max(18).optional(), supply: z.string().regex(/^\d{1,40}$/).optional() });

/** Decodes a Bitcoin reveal transaction so the creator can confirm it before anchoring. */
export async function POST(req: Request) {
  if (!allow(`etch:${clientIp(req)}`, 30)) return fail(429, "rate_limited", "Too many checks, try again in a minute");
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return fail(400, "invalid", "Send a 64-character txid");
  bitcoin();
  const { txid, name, divisibility, supply } = p.data;
  try {
    const expected = name != null && divisibility != null && supply != null ? { name, divisibility, supply: BigInt(supply) } : undefined;
    return ok(await checkEtching(txid.toLowerCase(), expected));
  } catch {
    return fail(502, "bitcoin_unreachable", "The Bitcoin data source did not answer; try again shortly");
  }
}
