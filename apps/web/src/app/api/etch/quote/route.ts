import { z } from "zod";
import { db } from "@rune4663/db";
import { etchedOnBitcoin, nameProblem, quoteEtch, relayFloatSats, RELAY_BUFFER_BPS, RELAY_DEADLINE_SECONDS } from "@rune4663/core/etch";
import { network } from "@/config/networks";
import { bitcoin, tipHeight } from "@/server/bitcoin";
import { allow, clientIp } from "@/server/ratelimit";
import { env } from "@/server/env";
import { fail, ok } from "@/server/http";

export const dynamic = "force-dynamic";
const body = z.object({ id: z.number().int().positive() });

/** Prices an ETH-funded etch for a Draft: Bitcoin fees at the next-block rate, converted at the live BTC/ETH rate. */
export async function POST(req: Request) {
  if (!allow(`quote:${clientIp(req)}`, 20)) return fail(429, "rate_limited", "Too many quotes, try again in a minute");
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return fail(400, "invalid", "Send the Draft id");
  const a = await db().artifact.findUnique({ where: { id: p.data.id } });
  if (!a) return fail(404, "not_found", "No Draft with this id");
  if (a.state !== "Draft") return fail(409, "not_draft", "This Rune is already anchored");
  bitcoin();
  try {
    const problem = nameProblem(a.runeName, await tipHeight(), network.bitcoinNetwork);
    if (problem) return fail(422, "name_unavailable", problem);
    if (await etchedOnBitcoin(a.runeName, network.bitcoinNetwork)) return fail(422, "name_unavailable", `${a.runeName} is already etched on Bitcoin. Pick another name for a new Draft.`);
    const q = await quoteEtch({ name: a.runeName, symbol: a.symbol, divisibility: a.divisibility, premine: BigInt(a.supply.toFixed(0)) * 10n ** BigInt(a.divisibility) });
    const relay = env().BTC_RELAY_ADDRESS;
    if (!relay || (await relayFloatSats(relay)) < q.sats * 2n) return fail(503, "relay_offline", "The relayer is topping up its Bitcoin float");
    return ok({
      sats: q.sats.toString(),
      feeRate: Number(q.feeRate),
      vbytes: Number(q.vbytes),
      ethPerBtc: q.ethPerBtc,
      costWei: q.costWei.toString(),
      quoteWei: q.quoteWei.toString(),
      bufferBps: Number(RELAY_BUFFER_BPS),
      platformFeeBps: 0,
      deadlineSeconds: RELAY_DEADLINE_SECONDS,
      quotedAt: new Date().toISOString(),
    });
  } catch {
    return fail(502, "quote_unavailable", "Bitcoin fees or the BTC/ETH rate did not load; try again shortly");
  }
}
