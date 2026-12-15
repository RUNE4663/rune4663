import { z } from "zod";
import { getCandles, getMarket } from "@/server/queries";
import { fail, intParam, ok } from "@/server/http";

export const dynamic = "force-dynamic";
const INTERVALS = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 } as const;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = intParam((await params).id);
  const interval = z.enum(Object.keys(INTERVALS) as [keyof typeof INTERVALS]).catch("5m").parse(new URL(req.url).searchParams.get("interval"));
  if (id == null) return fail(400, "bad_id", "Market id must be a positive integer");
  const m = await getMarket(id);
  if (!m) return fail(404, "not_found", "No market for this artifact");
  return ok({ interval, candles: await getCandles(id, INTERVALS[interval], m.divisibility) }, 5);
}
