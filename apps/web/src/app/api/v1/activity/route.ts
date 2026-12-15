import { getLifecycleFeed, getTrades } from "@/server/queries";
import { ok } from "@/server/http";

export const dynamic = "force-dynamic";
export async function GET() {
  const [trades, lifecycle] = await Promise.all([getTrades(null, 40), getLifecycleFeed(40)]);
  return ok({ trades, lifecycle }, 3);
}
