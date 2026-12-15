import { ethRates } from "@/server/rates";
import { fail, ok } from "@/server/http";

export const dynamic = "force-dynamic";
export async function GET() {
  const r = await ethRates();
  return r ? ok({ ethBtc: r.ethBtc, ethUsd: r.ethUsd, source: "coingecko", fetchedAt: new Date(r.at).toISOString() }, 60) : fail(503, "rates_unavailable", "Rate source unreachable");
}
